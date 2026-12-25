import { useRef, useState, type DragEvent, type FormEvent } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  FileText,
  FileType2,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { api, type PatientRecord } from '../api'
import { Field, input } from '../ui'
import CustomSelect from './CustomSelect'

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024 // 10 MB per file

const SUPPORTED_EXT_TO_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
}

const ALLOWED_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
])

const ACCEPT_ATTR =
  '.pdf,.doc,.docx,.jpg,.jpeg,.png,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png'

type UploadItem = {
  id: string
  file: File
  ext: string
  mimeType: string
  progress: number
  status: 'ready' | 'uploading' | 'success' | 'error'
  error?: string
}

function getFileExtension(name: string): string {
  const parts = name.split('.')
  return parts.length > 1 ? parts.pop()!.toLowerCase() : ''
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function validateFile(file: File): { ok: true; ext: string; mimeType: string } | { ok: false; error: string } {
  const ext = getFileExtension(file.name)
  const expectedMime = SUPPORTED_EXT_TO_MIME[ext]
  if (!expectedMime) {
    return {
      ok: false,
      error: `"${file.name}" is not a supported format. Please select a PDF, DOC, DOCX, JPG, JPEG, or PNG file.`,
    }
  }
  if (file.type && !ALLOWED_MIMES.has(file.type)) {
    return {
      ok: false,
      error: `"${file.name}" has an unsupported file type (${file.type}). Allowed: PDF, DOC, DOCX, JPG, JPEG, PNG.`,
    }
  }
  if (file.size === 0) {
    return { ok: false, error: `"${file.name}" is empty and cannot be uploaded.` }
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      error: `"${file.name}" (${formatFileSize(file.size)}) exceeds the 10 MB maximum file size limit.`,
    }
  }
  return { ok: true, ext: ext.toUpperCase(), mimeType: file.type || expectedMime }
}

function readFileWithProgress(file: File, onProgress: (pct: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.min(70, Math.round((ev.loaded / ev.total) * 70)))
      }
    }
    reader.onload = () => {
      onProgress(75)
      resolve(String(reader.result || ''))
    }
    reader.onerror = () => reject(new Error(`Unable to read "${file.name}".`))
    reader.readAsDataURL(file)
  })
}

function FileTypeIcon({ ext }: { ext: string }) {
  if (ext === 'PDF') {
    return (
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-red-50 text-red-600 ring-1 ring-red-100">
        <FileText size={21} />
      </span>
    )
  }
  if (ext === 'DOC' || ext === 'DOCX') {
    return (
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-[#2563EB] ring-1 ring-blue-100">
        <FileType2 size={21} />
      </span>
    )
  }
  return (
    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
      <ImageIcon size={21} />
    </span>
  )
}

export default function UploadMedicalReportSection({
  patients,
  fixedPatientId,
  fixedPatientName,
  onUploaded,
  onCancel,
  compact = false,
}: {
  patients?: PatientRecord[]
  fixedPatientId?: string
  fixedPatientName?: string
  onUploaded: (message: string) => void | Promise<void>
  onCancel?: () => void
  compact?: boolean
}) {
  const [patientId, setPatientId] = useState(fixedPatientId || '')
  const [prescriptionReference, setPrescriptionReference] = useState('')
  const [notes, setNotes] = useState('')
  const [items, setItems] = useState<UploadItem[]>([])
  const [isDragging, setIsDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [successMsg, setSuccessMsg] = useState('')
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const replaceInputRef = useRef<HTMLInputElement>(null)
  const dragDepthRef = useRef(0)

  const activePatientId = fixedPatientId || patientId

  const addFiles = (fileList: FileList | File[]) => {
    setSuccessMsg('')
    const newErrors: string[] = []
    const accepted: UploadItem[] = []

    Array.from(fileList).forEach((file) => {
      const check = validateFile(file)
      if (!check.ok) {
        newErrors.push(check.error)
        return
      }
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        ext: check.ext,
        mimeType: check.mimeType,
        progress: 0,
        status: 'ready',
      })
    })

    setErrors(newErrors)
    if (accepted.length > 0) {
      setItems((prev) => [...prev, ...accepted])
    }
  }

  const handleReplaceFile = (fileList: FileList | null) => {
    const file = fileList?.[0]
    if (!file || !replaceTargetId) return
    setSuccessMsg('')
    const check = validateFile(file)
    if (!check.ok) {
      setErrors([check.error])
      setReplaceTargetId(null)
      return
    }
    setErrors([])
    setItems((prev) =>
      prev.map((item) =>
        item.id === replaceTargetId
          ? { ...item, file, ext: check.ext, mimeType: check.mimeType, progress: 0, status: 'ready', error: undefined }
          : item,
      ),
    )
    setReplaceTargetId(null)
  }

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id))
    setSuccessMsg('')
  }

  const onDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current += 1
    setIsDragging(true)
  }

  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    if (!isDragging) setIsDragging(true)
  }

  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) setIsDragging(false)
  }

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current = 0
    setIsDragging(false)
    if (e.dataTransfer.files?.length) {
      addFiles(e.dataTransfer.files)
    }
  }

  const pendingItems = items.filter((item) => item.status !== 'success')
  const canUpload = Boolean(activePatientId) && pendingItems.length > 0 && !uploading

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setErrors([])
    setSuccessMsg('')

    if (!activePatientId) {
      setErrors(['Please select a patient before uploading medical reports.'])
      return
    }
    if (pendingItems.length === 0) {
      setErrors(['Please select at least one valid medical report file.'])
      return
    }

    setUploading(true)
    const uploadErrors: string[] = []
    let uploadedCount = 0

    for (const item of pendingItems) {
      setItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, status: 'uploading', progress: 12, error: undefined } : x)),
      )
      try {
        const base64Data = await readFileWithProgress(item.file, (pct) => {
          setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, progress: pct } : x)))
        })
        await api.uploadReport(activePatientId, {
          originalName: item.file.name,
          mimeType: item.mimeType,
          base64Data,
          prescriptionReference: prescriptionReference.trim(),
          notes: notes.trim(),
        })
        uploadedCount += 1
        setItems((prev) =>
          prev.map((x) => (x.id === item.id ? { ...x, status: 'success', progress: 100, error: undefined } : x)),
        )
      } catch (err) {
        const message = err instanceof Error ? err.message : `Failed to upload "${item.file.name}".`
        uploadErrors.push(message)
        setItems((prev) =>
          prev.map((x) => (x.id === item.id ? { ...x, status: 'error', progress: 0, error: message } : x)),
        )
      }
    }

    setUploading(false)
    if (uploadErrors.length > 0) setErrors(uploadErrors)
    if (uploadedCount > 0) {
      const msg =
        uploadedCount === 1
          ? 'Medical report uploaded securely and saved to the patient record.'
          : `${uploadedCount} medical reports uploaded securely and saved to the patient record.`
      setSuccessMsg(msg)
      await onUploaded(msg)
    }
  }

  const formatBadges = [
    { label: 'PDF', ext: '.pdf', cls: 'bg-red-50 text-red-700 border-red-200' },
    { label: 'DOC', ext: '.doc', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
    { label: 'DOCX', ext: '.docx', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
    { label: 'JPEG', ext: '.jpg', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    { label: 'PNG', ext: '.png', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  ]

  return (
    <section
      className={`${
        compact ? 'bg-white' : 'rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.04)] sm:p-7'
      }`}
    >
      {/* Hidden Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPT_ATTR}
        aria-label="Browse medical report files"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) addFiles(e.target.files)
          e.target.value = ''
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept={ACCEPT_ATTR}
        aria-label="Replace selected medical report file"
        className="hidden"
        onChange={(e) => {
          handleReplaceFile(e.target.files)
          e.target.value = ''
        }}
      />

      {/* Header */}
      {!compact && (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">Upload Medical Report</h2>
            <p className="mt-1 text-sm text-slate-500">
              Upload patient medical documents securely for analysis and record management.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-100 bg-[#F8FAFC] px-3 py-1 text-xs font-semibold text-[#2563EB]">
            <ShieldCheck size={14} /> Encrypted RBAC Storage
          </span>
        </div>
      )}

      {compact && (
        <div className="mb-4">
          <p className="text-sm text-slate-500">
            Upload patient medical documents securely for analysis and record management
            {fixedPatientName ? (
              <>
                {' '}
                — <strong className="text-slate-800">{fixedPatientName}</strong>.
              </>
            ) : (
              '.'
            )}
          </p>
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
        {/* Patient + Metadata Fields */}
        <div className={`grid gap-3.5 ${fixedPatientId ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
          {!fixedPatientId && (
            <Field title="Patient">
              <CustomSelect
                required
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
                className={input}
                aria-label="Select patient"
              >
                <option value="">Select patient…</option>
                {(patients ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.patient_name} ({p.id})
                  </option>
                ))}
              </CustomSelect>
            </Field>
          )}
          <Field title="Prescription Reference">
            <input
              value={prescriptionReference}
              onChange={(e) => setPrescriptionReference(e.target.value)}
              className={input}
              placeholder="Enter your prescription reference"
            />
          </Field>
          <Field title="Notes">
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={input}
              placeholder="Enter your notes"
            />
          </Field>
        </div>

        {/* Drag & Drop Upload Container */}
        <div
          role="region"
          aria-label="Medical report drag and drop upload area"
          onDragEnter={onDragEnter}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          className={`group rounded-2xl border-2 border-dashed p-7 text-center transition-all duration-200 sm:p-10 ${
            isDragging
              ? 'scale-[1.01] border-[#2563EB] bg-blue-50 shadow-inner'
              : 'border-blue-300 bg-[#F8FAFC] hover:border-[#2563EB] hover:bg-blue-50/60'
          }`}
        >
          <div
            className={`mx-auto mb-4 grid size-16 place-items-center rounded-2xl bg-white shadow-sm ring-1 transition-transform duration-200 ${
              isDragging
                ? 'scale-110 text-[#2563EB] ring-blue-200'
                : 'text-[#2563EB] ring-blue-100 group-hover:-translate-y-0.5 group-hover:ring-blue-200'
            }`}
          >
            <CloudUpload size={34} strokeWidth={1.8} />
          </div>
          <p className="text-base font-bold text-slate-900 sm:text-lg">Drag &amp; Drop your files here</p>
          <p className="my-2 text-xs font-semibold tracking-wider text-slate-400 uppercase">or</p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-[#2563EB] shadow-xs ring-1 ring-blue-200 transition-all duration-150 hover:bg-[#2563EB] hover:text-white hover:ring-[#2563EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FolderOpen size={17} />
            Browse Files
          </button>
          <p className="mt-3 text-xs text-slate-500">Select one or multiple documents · Maximum 10 MB per file</p>
        </div>

        {/* Supported File Formats Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-600">Supported formats:</span>
            {formatBadges.map((f) => (
              <span
                key={f.label}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${f.cls}`}
              >
                {f.label}
                <span className="font-normal opacity-80">({f.ext})</span>
              </span>
            ))}
          </div>
          <span className="text-xs font-medium text-slate-500">Max size: 10 MB / file</span>
        </div>

        {/* Error Messages */}
        {errors.length > 0 && (
          <div role="alert" className="space-y-1 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {errors.map((err, idx) => (
              <p key={idx} className="flex items-start gap-2">
                <AlertCircle size={15} className="mt-0.5 shrink-0 text-red-600" />
                <span>{err}</span>
              </p>
            ))}
          </div>
        )}

        {/* Success Notification */}
        {successMsg && (
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900"
          >
            <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Selected / Uploaded Files Preview List */}
        {items.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold tracking-wider text-slate-600 uppercase">
                Selected Documents ({items.length})
              </h3>
              {!uploading && (
                <button
                  type="button"
                  onClick={() => {
                    setItems([])
                    setErrors([])
                    setSuccessMsg('')
                  }}
                  className="text-xs font-semibold text-slate-500 transition hover:text-red-600"
                >
                  Clear all
                </button>
              )}
            </div>

            <ul className="space-y-2.5">
              {items.map((item) => (
                <li
                  key={item.id}
                  className={`rounded-xl border bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition ${
                    item.status === 'success'
                      ? 'border-emerald-200 bg-emerald-50/20'
                      : item.status === 'error'
                        ? 'border-red-200 bg-red-50/20'
                        : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <FileTypeIcon ext={item.ext} />

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-bold text-slate-900">{item.file.name}</p>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 uppercase">
                          {item.ext}
                        </span>
                        <span className="text-xs font-medium text-slate-500">{formatFileSize(item.file.size)}</span>
                      </div>

                      {/* Progress Bar / Status */}
                      {item.status === 'uploading' && (
                        <div className="mt-2">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-[#2563EB] transition-all duration-200"
                              style={{ width: `${item.progress}%` }}
                            />
                          </div>
                          <p className="mt-1 text-[11px] font-semibold text-[#2563EB]">Uploading… {item.progress}%</p>
                        </div>
                      )}

                      {item.status === 'ready' && (
                        <p className="mt-1 text-[11px] font-medium text-slate-500">Ready to upload</p>
                      )}

                      {item.status === 'success' && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                          <CheckCircle2 size={13} /> Uploaded successfully
                        </p>
                      )}

                      {item.status === 'error' && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-red-700">
                          <AlertCircle size={13} /> {item.error || 'Upload failed'}
                        </p>
                      )}
                    </div>

                    {/* Replace & Remove Actions */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={uploading}
                        title="Replace file"
                        onClick={() => {
                          setReplaceTargetId(item.id)
                          replaceInputRef.current?.click()
                        }}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 hover:text-[#2563EB] disabled:opacity-50"
                      >
                        <RefreshCw size={13} />
                        <span className="hidden sm:inline">Replace</span>
                      </button>
                      <button
                        type="button"
                        disabled={uploading}
                        title="Remove file"
                        aria-label={`Remove ${item.file.name}`}
                        onClick={() => removeItem(item.id)}
                        className="grid size-9 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              disabled={uploading}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={!canUpload}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none"
          >
            {uploading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Uploading Medical Report…
              </>
            ) : (
              <>
                <CloudUpload size={17} />
                Upload Medical Report
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  )
}

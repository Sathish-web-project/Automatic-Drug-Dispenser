import { useCallback, useEffect, useState } from 'react'
import { Download, Eye, FileText, Loader2, RefreshCw, Trash2 } from 'lucide-react'
import { api, type MedicalReport, type PatientRecord } from '../../api'
import UploadMedicalReportSection from '../../components/UploadMedicalReportSection'
import { Badge, button, card, Modal, select } from '../../ui'
import CustomSelect from '../../components/CustomSelect'

export default function MedicalReportsPage() {
  const [reports, setReports] = useState<MedicalReport[]>([])
  const [patients, setPatients] = useState<PatientRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [preview, setPreview] = useState<MedicalReport | null>(null)
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [rRes, pRes] = await Promise.all([api.listReports(), api.listPatients()])
      setReports(rRes.reports)
      setPatients(pRes.patients)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const updateVerify = async (id: string, status: 'Pending Review' | 'Verified' | 'Rejected') => {
    await api.verifyReport(id, status)
    setNotice(`Report verification updated to ${status}.`)
    await load()
  }

  const remove = async (id: string) => {
    await api.deleteReport(id)
    setNotice('Report removed.')
    await load()
  }

  const canInlinePreview = (mime: string) => mime === 'application/pdf' || mime.startsWith('image/')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-[.12em] text-blue-700 uppercase">Admin Only · Secure Document Vault</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink">Medical Reports</h1>
          <p className="mt-1 text-sm text-muted">
            Manage and verify authorized patient medical documents served only through RBAC-protected endpoints.
          </p>
        </div>
        <button type="button" className={button} onClick={() => void load()}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {/* Redesigned Upload Medical Report Section */}
      <UploadMedicalReportSection
        patients={patients}
        onUploaded={async (msg) => {
          setNotice(msg)
          await load()
        }}
      />

      {notice && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-900">
          {notice}
        </p>
      )}

      <section className={`${card} overflow-hidden`}>
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted">
            <Loader2 size={16} className="animate-spin text-brand" /> Loading reports…
          </div>
        ) : reports.length === 0 ? (
          <div className="p-10 text-center">
            <FileText size={28} className="mx-auto mb-2 text-muted" />
            <p className="text-sm font-semibold">No medical reports uploaded yet</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-muted uppercase">
                <tr>
                  <th className="px-4 py-3">Report</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Rx Ref</th>
                  <th className="px-4 py-3">Verification</th>
                  <th className="px-4 py-3">Uploaded</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((r) => (
                  <tr key={r.id} className="border-t border-line">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-ink">{r.original_name}</p>
                      <p className="text-xs text-muted">
                        {r.id} · {(r.file_size / 1024).toFixed(1)} KB
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      {r.patient_name}
                      <span className="ml-1.5 font-mono text-xs text-muted">{r.patient_id}</span>
                    </td>
                    <td className="px-4 py-3 text-xs">{r.prescription_reference || '—'}</td>
                    <td className="px-4 py-3">
                      <CustomSelect
                        value={r.verification_status}
                        onChange={(e) => void updateVerify(r.id, e.target.value as MedicalReport['verification_status'])}
                        className={`${select} min-h-9 py-1 text-xs`}
                      >
                        <option value="Pending Review">Pending Review</option>
                        <option value="Verified">Verified</option>
                        <option value="Rejected">Rejected</option>
                      </CustomSelect>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">
                      {new Date(r.uploaded_at).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1.5">
                        {canInlinePreview(r.mime_type) ? (
                          <button type="button" className={button} onClick={() => setPreview(r)}>
                            <Eye size={14} /> View
                          </button>
                        ) : (
                          <a href={`/api/medical-reports/${r.id}/file`} download={r.original_name} className={button}>
                            <Download size={14} /> Download
                          </a>
                        )}
                        <button type="button" className={button} onClick={() => void remove(r.id)} title="Delete report">
                          <Trash2 size={14} className="text-red-600" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {preview && (
        <Modal title={`${preview.original_name} · ${preview.patient_name}`} wide onClose={() => setPreview(null)}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>
              Ref: <strong className="text-ink">{preview.prescription_reference || '—'}</strong> · Uploaded by {preview.uploaded_by}
            </span>
            <Badge text={preview.verification_status} />
          </div>
          {preview.mime_type === 'application/pdf' ? (
            <iframe title={preview.original_name} src={`/api/medical-reports/${preview.id}/file`} className="h-[65vh] w-full rounded-lg border border-line" />
          ) : (
            <img src={`/api/medical-reports/${preview.id}/file`} alt={preview.original_name} className="mx-auto max-h-[65vh] rounded-lg border border-line object-contain" />
          )}
        </Modal>
      )}
    </div>
  )
}

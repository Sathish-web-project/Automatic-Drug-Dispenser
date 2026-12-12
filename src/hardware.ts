export const statuses = ['Installed', 'Not Installed', 'Pending', 'Needs Inspection', 'Fault Detected'] as const
export const categories = ['Electronics', 'Mechanical', 'Sensors', 'Power', 'Display', 'Structural'] as const
export const views = ['Assembled', 'Front', 'Rear', 'Left Side', 'Right Side', 'Top', 'Internal', 'Exploded'] as const
export type View = typeof views[number]
export type Part = { id: string; name: string; category: typeof categories[number]; quantity: number; location: string; connection: string; description: string; status: typeof statuses[number] }

const rows: [string, Part['category'], number, string, string, string][] = [
  ['ESP32 Development Board','Electronics',1,'Lower electronics bay','Digital I/O','Coordinates the dispenser, reads sensors, and communicates device events to the software.'],
  ['Stepper Motor','Mechanical',1,'Below the carousel','Motor driver','Indexes the medicine carousel to align the selected compartment with the dispensing gate.'],
  ['Motor Driver','Electronics',1,'Lower electronics bay','Control interface','Drives the stepper motor in response to commands from the controller.'],
  ['TFT LCD Display','Display',1,'Upper front panel','Display interface','Shows the dispenser interface, status, and collection prompts.'],
  ['IR Sensor','Sensors',1,'Dispensing chute','Digital input','Detects a passing item in the dispensing path. This signal is not proof of ingestion.'],
  ['Buzzer','Electronics',1,'Upper front panel','Alarm output','Provides an audible local alert when collection needs attention.'],
  ['Power Supply','Power',1,'Rear electronics bay','DC power','Supplies power to the controller and supported modules.'],
  ['RTC Module','Electronics',1,'Lower electronics bay','Timekeeping bus','Maintains a local time reference for the controller.'],
  ['Servo Motor','Mechanical',1,'Beside dispensing gate','Servo control','Moves the gate to open or close the chute.'],
  ['Limit Switch','Sensors',1,'Carousel reference point','Digital input','Provides a reference position for the rotating assembly.'],
  ['Weight Sensor','Sensors',1,'Under collection tray','Sensor interface','Supports tray presence measurements in a future calibrated prototype.'],
  ['Battery Backup','Power',1,'Lower rear bay','Backup power','Provides a design provision for backup power.'],
  ['PCB','Electronics',1,'Base electronics bay','Board interconnect','Mounts and connects the electronics modules.'],
  ['Connecting Wires','Electronics',1,'Internal cable path','Wiring harness','Routes power and signal connections between modules.'],
  ['Outer Enclosure','Structural',1,'Exterior housing','Mechanical mounting','Protects the medication and internal assemblies.'],
  ['Transparent Front Door','Structural',1,'Front chamber','Hinged mounting','Provides visibility into the carousel chamber.'],
  ['Rotating Medicine Carousel','Mechanical',1,'Main chamber','Shaft coupling','Rotates to align individual containers with the dispensing gate.'],
  ['Medicine Containers','Mechanical',8,'Carousel slots','Removable mounting','Keep the sample medication compartments separate.'],
  ['Central Rotating Shaft','Mechanical',1,'Carousel centerline','Shaft coupling','Transfers rotation from the motor to the carousel.'],
  ['Bearings','Mechanical',2,'Shaft supports','Press-fit support','Support the shaft and allow rotation.'],
  ['Dispensing Gate','Mechanical',1,'Below the carousel','Servo linkage','Regulates access to the dispensing chute.'],
  ['Medicine Collection Tray','Mechanical',1,'Lower front panel','Removable mounting','Receives dispensed medication for collection.'],
  ['Motor Mount','Structural',1,'Lower chassis','Fastened mounting','Locates and supports the motor beneath the carousel.'],
  ['Hinges','Structural',2,'Front door edge','Fastened mounting','Allow the chamber door to open.'],
  ['Screws and Mounting Brackets','Structural',8,'Enclosure mounting points','Fastened mounting','Secure the enclosure and interior assemblies.'],
]
export const initialParts: Part[] = rows.map(([name,category,quantity,location,connection,description], index) => ({
  id: `HW-${String(index+1).padStart(3,'0')}`, name, category, quantity, location, connection, description,
  status: index === 1 || index === 4 ? 'Needs Inspection' : index === 6 || index === 11 ? 'Not Installed' : 'Pending',
}))

export type HardwareEvent = { type: 'status' | 'dispensed' | 'collected' | 'missed' | 'alarm' | 'log'; deviceId: string; at: string; doseId?: string; message?: string }
export interface DeviceGateway {
  register(deviceId: string): Promise<void>
  syncSchedule(deviceId: string, doses: readonly { id: string; at: string; prescriptionId: string }[]): Promise<void>
  requestDispense(deviceId: string, doseId: string): Promise<void>
  subscribe(listener: (event: HardwareEvent) => void): () => void
}

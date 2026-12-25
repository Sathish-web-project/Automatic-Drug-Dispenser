import mqtt, { type MqttClient } from 'mqtt'
import type { Server as SocketIOServer } from 'socket.io'

const BROKER_URL = process.env.MQTT_BROKER_URL || 'mqtt://localhost:1883'

export class MqttService {
  private client: MqttClient | null = null

  constructor(private io: SocketIOServer) {}

  connect() {
    this.client = mqtt.connect(BROKER_URL, {
      reconnectPeriod: 5000,
      connectTimeout: 10000,
    })

    this.client.on('connect', () => {
      console.log(`[MQTT] Connected to ${BROKER_URL}`)
      this.client?.subscribe([
        'smartdispenser/+/status',
        'smartdispenser/+/telemetry',
        'smartdispenser/+/response',
        'smartdispenser/+/alert',
      ])
    })

    this.client.on('message', (topic, payload) => {
      const parts = topic.split('/')
      const deviceId = parts[1]
      const channel = parts[2]
      let data: Record<string, unknown> = {}
      try {
        data = JSON.parse(payload.toString())
      } catch {
        data = { raw: payload.toString() }
      }

      const event = {
        deviceId,
        channel,
        data,
        timestamp: new Date().toISOString(),
      }
      this.io.emit(`device:${channel}`, event)
    })

    this.client.on('error', (err) => {
      console.warn('[MQTT] Connection warning:', err.message)
    })
  }

  publishDispenseCommand(deviceId: string, payload: { scheduleId: number; compartment: number; doseId: string }) {
    if (!this.client?.connected) {
      throw new Error('MQTT broker is not connected. Cannot send dispensing command.')
    }
    const topic = `smartdispenser/${deviceId}/command`
    this.client.publish(topic, JSON.stringify({ action: 'DISPENSE', ...payload, timestamp: new Date().toISOString() }), { qos: 1 })
  }

  publishAlarmCommand(deviceId: string, action: 'ALARM_ON' | 'ALARM_OFF' | 'CANCEL', doseId: string) {
    if (!this.client?.connected) return false
    const topic = `smartdispenser/${deviceId}/command`
    this.client.publish(topic, JSON.stringify({ action, doseId, timestamp: new Date().toISOString() }), { qos: 1 })
    return true
  }
}

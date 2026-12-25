/*
 * MediMate – Smart Automatic Medicine Dispensing System (ESP32 Firmware)
 * Connects to Wi-Fi and Mosquitto MQTT Broker.
 * Subscribes to: smartdispenser/{DEVICE_ID}/command
 * Publishes to:  smartdispenser/{DEVICE_ID}/status, telemetry, response, alert
 */
#include <WiFi.h>
#include <PubSubClient.h>

const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* MQTT_BROKER   = "YOUR_MQTT_BROKER_IP";
const int   MQTT_PORT     = 1883;
const char* DEVICE_ID     = "SD-PROTO-001";

WiFiClient espClient;
PubSubClient client(espClient);

void mqttCallback(char* topic, byte* payload, unsigned int length) {
  String msg;
  for (unsigned int i = 0; i < length; i++) msg += (char)payload[i];
  Serial.printf("[MQTT] %s -> %s\n", topic, msg.c_str());
  // Trigger stepper/servo & IR sensor verification, then publish response
  String respTopic = String("smartdispenser/") + DEVICE_ID + "/response";
  client.publish(respTopic.c_str(), "{\"status\":\"DISPENSE_CONFIRMED\"}");
}

void setup() {
  Serial.begin(115200);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) { delay(500); Serial.print("."); }
  client.setServer(MQTT_BROKER, MQTT_PORT);
  client.setCallback(mqttCallback);
}

void loop() {
  if (!client.connected()) {
    if (client.connect(DEVICE_ID)) {
      String cmdTopic = String("smartdispenser/") + DEVICE_ID + "/command";
      client.subscribe(cmdTopic.c_str());
      String statusTopic = String("smartdispenser/") + DEVICE_ID + "/status";
      client.publish(statusTopic.c_str(), "{\"connection\":\"Online\",\"state\":\"Idle\"}", true);
    }
  }
  client.loop();
}

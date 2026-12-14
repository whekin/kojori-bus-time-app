package expo.modules.deviceheading

import android.content.Context
import android.hardware.GeomagneticField
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.hypot

/**
 * Tells which way the rider faces. expo-location works it out of the bare compass and accelerometer, so every
 * move of the hand swings it, and it goes by the top edge, which points at random once the phone is held upright.
 * This reads the rotation vector, which Android steadies with the gyroscope, and looks past the phone as well.
 */
class DeviceHeadingModule : Module(), SensorEventListener {
  private val sensors get() = appContext.reactContext?.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
  private val turn = FloatArray(9)
  private var wanted = false
  private var compass = SensorManager.SENSOR_STATUS_UNRELIABLE
  private var known = false
  private var last: Double? = null
  private var lastSure = false

  // Magnetic north is some 7° off here, and the same all over the city.
  private val declination by lazy {
    GeomagneticField(TBILISI_LAT, TBILISI_LON, TBILISI_HEIGHT, System.currentTimeMillis()).declination
  }

  override fun definition() = ModuleDefinition {
    Name("DeviceHeading")
    Events(HEADING)
    OnStartObserving(HEADING) {
      wanted = true
      start()
    }
    OnStopObserving(HEADING) {
      wanted = false
      stop()
    }
    OnActivityEntersForeground { if (wanted) start() }
    OnActivityEntersBackground { stop() }
    OnDestroy { stop() }
  }

  private fun start() {
    stop()
    val sensors = sensors ?: return
    // Without a gyroscope there is no such sensor, and nothing steady to show.
    val rotation = sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) ?: return
    val magnet = sensors.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD) ?: return
    sensors.registerListener(this, rotation, SensorManager.SENSOR_DELAY_UI)
    // Only for how sure it is of itself: few phones say that about the rotation vector.
    sensors.registerListener(this, magnet, SensorManager.SENSOR_DELAY_NORMAL)
  }

  private fun stop() {
    sensors?.unregisterListener(this)
    compass = SensorManager.SENSOR_STATUS_UNRELIABLE
    known = false
    last = null
  }

  override fun onSensorChanged(event: SensorEvent) {
    if (event.sensor.type == Sensor.TYPE_MAGNETIC_FIELD) {
      compass = event.accuracy
      // Once it has known north, the gyroscope holds on to it.
      if (compass > SensorManager.SENSOR_STATUS_UNRELIABLE) known = true
      return
    }
    if (!known) return
    SensorManager.getRotationMatrixFromVector(turn, event.values)
    // The top edge of the phone plus the way its back looks, as seen on the ground: flat on the palm the first one
    // counts, upright before the face the second. `facing` in src/map/turn.ts does the same for the web.
    val east = turn[1] - turn[2]
    val north = turn[4] - turn[5]
    if (hypot(east, north) < LEAST_REACH) return
    val degrees = (Math.toDegrees(atan2(east, north).toDouble()) + declination + 360) % 360
    // Metal, magnets and laptops nearby make it unsure: common enough to tell the rider, not to fall silent.
    val sure = compass >= SensorManager.SENSOR_STATUS_ACCURACY_MEDIUM
    last?.let { if (sure == lastSure && abs((degrees - it + 540) % 360 - 180) < LEAST_TURN) return }
    last = degrees
    lastSure = sure
    sendEvent(HEADING, mapOf("degrees" to degrees, "sure" to sure))
  }

  override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) = Unit

  companion object {
    private const val HEADING = "onHeading"
    /** Smaller turns than this, in degrees, are the hand trembling. */
    private const val LEAST_TURN = 2.0
    /** Nearly face down, held over the head, the phone points nowhere on the ground. */
    private const val LEAST_REACH = 0.25f
    private const val TBILISI_LAT = 41.7f
    private const val TBILISI_LON = 44.8f
    private const val TBILISI_HEIGHT = 500f
  }
}

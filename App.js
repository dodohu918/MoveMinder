import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View, TouchableOpacity, Alert, ScrollView } from 'react-native';
import { useState, useEffect, useRef } from 'react';
import { Accelerometer } from 'expo-sensors';
import { Audio } from 'expo-av';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { activateKeepAwakeAsync, deactivateKeepAwakeAsync } from 'expo-keep-awake';

export default function App() {
  const [isMonitoring, setIsMonitoring] = useState(false);
  const [timeThreshold, setTimeThreshold] = useState(10); // seconds
  const [isAlarming, setIsAlarming] = useState(false);
  const [currentTime, setCurrentTime] = useState(Date.now()); // For live timer updates
  const [sound, setSound] = useState(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [hasAudioPermission, setHasAudioPermission] = useState(null);
  const [flashEnabled, setFlashEnabled] = useState(false);
  const [screenFlashEnabled, setScreenFlashEnabled] = useState(false);
  const [flashColor, setFlashColor] = useState('red'); // 'red' or 'yellow'
  const [monitorAxis, setMonitorAxis] = useState('all'); // 'x', 'y', 'z', or 'all'
  const [sensitivity, setSensitivity] = useState(0.1); // Movement threshold

  const subscription = useRef(null);
  const checkInterval = useRef(null);
  const flashInterval = useRef(null);
  const displayUpdateInterval = useRef(null);
  const lastMovementTimeRef = useRef(Date.now());
  const baselineValues = useRef({ x: 0, y: 0, z: 0 });
  const flashColorRef = useRef('red');

  // Request permissions
  useEffect(() => {
    (async () => {
      const { status: audioStatus } = await Audio.requestPermissionsAsync();
      setHasAudioPermission(audioStatus === 'granted');

      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
      });
    })();
  }, []);

  // Check if there's significant movement based on selected axis
  const hasSignificantMovement = (x, y, z) => {
    if (monitorAxis === 'x') {
      // Monitor only X-axis (left/right tilt)
      const change = Math.abs(x - baselineValues.current.x);
      return change > sensitivity;
    } else if (monitorAxis === 'y') {
      // Monitor only Y-axis (forward/backward tilt)
      const change = Math.abs(y - baselineValues.current.y);
      return change > sensitivity;
    } else if (monitorAxis === 'z') {
      // Monitor only Z-axis (up/down movement)
      const change = Math.abs(z - baselineValues.current.z);
      return change > sensitivity;
    } else {
      // Monitor all axes (default behavior)
      const magnitude = Math.sqrt(x * x + y * y + z * z);
      const normalizedMagnitude = Math.abs(magnitude - 1.0); // 1.0 is gravity
      return normalizedMagnitude > sensitivity;
    }
  };

  // Start flash (both LED and screen)
  const startFlash = () => {
    console.log('Flash started - initial color: red');

    // Set initial state to true to start the flash
    setFlashEnabled(true);
    setScreenFlashEnabled(true);
    setFlashColor('red');
    flashColorRef.current = 'red';

    // Use a timestamp-based approach with requestAnimationFrame for more reliable timing
    let lastToggle = Date.now();
    let isRunning = true;

    const flashLoop = () => {
      if (!isRunning) return;

      const now = Date.now();
      if (now - lastToggle >= 500) {
        console.log('Toggling flash...');
        lastToggle = now;

        // Toggle LED flash
        setFlashEnabled(prev => !prev);

        // Toggle screen color between red and black
        flashColorRef.current = flashColorRef.current === 'red' ? 'black' : 'red';
        setFlashColor(flashColorRef.current);
        console.log('Color now:', flashColorRef.current);
      }

      requestAnimationFrame(flashLoop);
    };

    // Start the animation loop
    requestAnimationFrame(flashLoop);

    // Store a function to stop the loop
    flashInterval.current = {
      stop: () => {
        isRunning = false;
      }
    };

    console.log('Flash loop started');
  };

  // Stop flash (both LED and screen)
  const stopFlash = () => {
    if (flashInterval.current) {
      if (flashInterval.current.stop) {
        flashInterval.current.stop();
      } else {
        clearInterval(flashInterval.current);
      }
      flashInterval.current = null;
    }
    setFlashEnabled(false);
    setScreenFlashEnabled(false);
  };

  // Play alarm sound
  const playAlarm = async () => {
    try {
      // Create a beeping sound by playing a tone repeatedly
      const { sound: alarmSound } = await Audio.Sound.createAsync(
        { uri: 'https://www.soundjay.com/misc/sounds/bell-ringing-05.mp3' },
        { isLooping: true, volume: 1.0 }
      );
      setSound(alarmSound);
      await alarmSound.playAsync();
    } catch (error) {
      console.log('Error playing sound:', error);
      // Create a simple repeating alert as fallback
      const interval = setInterval(() => {
        Alert.alert('ALARM!', 'No movement detected!');
      }, 2000);
      // Store interval ID in a way we can clear it later
      setSound({ _interval: interval });
    }
  };

  // Stop alarm
  const stopAlarm = async () => {
    if (sound) {
      if (sound._interval) {
        clearInterval(sound._interval);
      } else {
        await sound.stopAsync();
        await sound.unloadAsync();
      }
      setSound(null);
    }
    stopFlash();
    setIsAlarming(false);
  };

  // Start monitoring
  const startMonitoring = async () => {
    if (!permission?.granted || !hasAudioPermission) {
      Alert.alert('Permissions Required', 'Please grant camera and audio permissions');
      if (!permission?.granted) {
        await requestPermission();
      }
      return;
    }

    const now = Date.now();
    setIsMonitoring(true);
    lastMovementTimeRef.current = now;
    setCurrentTime(now);
    await activateKeepAwakeAsync(); // Keep screen awake

    // Set baseline values - capture initial accelerometer position
    let baselineSet = false;

    // Subscribe to accelerometer
    subscription.current = Accelerometer.addListener(accelerometerData => {
      const { x, y, z } = accelerometerData;

      // Set baseline on first reading
      if (!baselineSet) {
        baselineValues.current = { x, y, z };
        baselineSet = true;
        console.log('Baseline set:', { x, y, z });
        return;
      }

      if (hasSignificantMovement(x, y, z)) {
        const now = Date.now();
        lastMovementTimeRef.current = now;

        // Debug logging for Z-axis
        if (monitorAxis === 'z') {
          const change = Math.abs(z - baselineValues.current.z);
          console.log('Z-axis movement detected:', {
            current: z,
            baseline: baselineValues.current.z,
            change,
            sensitivity
          });
        }

        // If alarming and movement detected, stop alarm
        if (isAlarming) {
          stopAlarm();
        }
      }
    });

    Accelerometer.setUpdateInterval(100); // Check every 100ms

    // Update display timer every second
    displayUpdateInterval.current = setInterval(() => {
      setCurrentTime(Date.now()); // Force re-render to update timer display
    }, 1000);

    // Check if no movement threshold exceeded
    checkInterval.current = setInterval(() => {
      const timeSinceLastMovement = (Date.now() - lastMovementTimeRef.current) / 1000;

      if (timeSinceLastMovement >= timeThreshold && !isAlarming) {
        setIsAlarming(true);
        playAlarm();
        startFlash();
      }
    }, 1000); // Check every second
  };

  // Stop monitoring
  const stopMonitoring = async () => {
    setIsMonitoring(false);

    if (subscription.current) {
      subscription.current.remove();
      subscription.current = null;
    }

    if (checkInterval.current) {
      clearInterval(checkInterval.current);
      checkInterval.current = null;
    }

    if (displayUpdateInterval.current) {
      clearInterval(displayUpdateInterval.current);
      displayUpdateInterval.current = null;
    }

    await stopAlarm();
    await deactivateKeepAwakeAsync();
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (subscription.current) subscription.current.remove();
      if (checkInterval.current) clearInterval(checkInterval.current);
      if (displayUpdateInterval.current) clearInterval(displayUpdateInterval.current);
      if (flashInterval.current) clearInterval(flashInterval.current);
      if (sound) {
        sound.unloadAsync();
      }
    };
  }, [sound]);

  const timeSinceMovement = Math.floor((Date.now() - lastMovementTimeRef.current) / 1000);

  return (
    <View style={styles.container}>
      {permission?.granted && (
        <CameraView
          style={styles.camera}
          facing="back"
          enableTorch={flashEnabled}
        />
      )}

      {/* Red/Black screen flash overlay */}
      {screenFlashEnabled && (
        <View style={[styles.flashOverlay, flashColor === 'red' ? styles.flashRed : styles.flashBlack]} />
      )}

      <View style={styles.overlay}>
        <Text style={styles.title}>MoveMinder</Text>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={true}
        >
          <View style={styles.statusContainer}>
            <Text style={styles.statusLabel}>Status:</Text>
            <Text style={[styles.statusText, isAlarming && styles.alarmText]}>
              {isAlarming ? '🚨 ALARM!' : isMonitoring ? '✓ Monitoring' : '● Stopped'}
            </Text>
          </View>

          {isMonitoring && (
            <View style={styles.timerContainer}>
              <Text style={styles.timerLabel}>Time since movement:</Text>
              <Text style={styles.timerText}>{timeSinceMovement}s / {timeThreshold}s</Text>
            </View>
          )}

          <View style={styles.thresholdContainer}>
          <Text style={styles.label}>Alarm after: {timeThreshold >= 60 ? `${Math.floor(timeThreshold / 60)}m ${timeThreshold % 60}s` : `${timeThreshold}s`}</Text>

          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={styles.smallButton}
              onPress={() => setTimeThreshold(Math.max(5, timeThreshold - 5))}
              disabled={isMonitoring}
            >
              <Text style={styles.smallButtonText}>-5s</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.smallButton}
              onPress={() => setTimeThreshold(timeThreshold + 5)}
              disabled={isMonitoring}
            >
              <Text style={styles.smallButtonText}>+5s</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.presetLabel}>Quick adjust:</Text>
          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={styles.presetButton}
              onPress={() => setTimeThreshold(Math.max(5, timeThreshold - 60))}
              disabled={isMonitoring}
            >
              <Text style={styles.presetButtonText}>-1 min</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.presetButton}
              onPress={() => setTimeThreshold(timeThreshold + 60)}
              disabled={isMonitoring}
            >
              <Text style={styles.presetButtonText}>+1 min</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={styles.presetButton}
              onPress={() => setTimeThreshold(Math.max(5, timeThreshold - 600))}
              disabled={isMonitoring}
            >
              <Text style={styles.presetButtonText}>-10 min</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.presetButton}
              onPress={() => setTimeThreshold(timeThreshold + 600)}
              disabled={isMonitoring}
            >
              <Text style={styles.presetButtonText}>+10 min</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={styles.presetButton}
              onPress={() => setTimeThreshold(Math.max(5, timeThreshold - 1800))}
              disabled={isMonitoring}
            >
              <Text style={styles.presetButtonText}>-30 min</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.presetButton}
              onPress={() => setTimeThreshold(timeThreshold + 1800)}
              disabled={isMonitoring}
            >
              <Text style={styles.presetButtonText}>+30 min</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.axisContainer}>
          <Text style={styles.label}>Monitor Axis:</Text>
          <View style={styles.axisButtonRow}>
            <TouchableOpacity
              style={[styles.axisButton, monitorAxis === 'all' && styles.axisButtonActive]}
              onPress={() => setMonitorAxis('all')}
              disabled={isMonitoring}
            >
              <Text style={[styles.axisButtonText, monitorAxis === 'all' && styles.axisButtonTextActive]}>All</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.axisButton, monitorAxis === 'x' && styles.axisButtonActive]}
              onPress={() => setMonitorAxis('x')}
              disabled={isMonitoring}
            >
              <Text style={[styles.axisButtonText, monitorAxis === 'x' && styles.axisButtonTextActive]}>X-axis</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.axisButton, monitorAxis === 'y' && styles.axisButtonActive]}
              onPress={() => setMonitorAxis('y')}
              disabled={isMonitoring}
            >
              <Text style={[styles.axisButtonText, monitorAxis === 'y' && styles.axisButtonTextActive]}>Y-axis</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.axisButton, monitorAxis === 'z' && styles.axisButtonActive]}
              onPress={() => setMonitorAxis('z')}
              disabled={isMonitoring}
            >
              <Text style={[styles.axisButtonText, monitorAxis === 'z' && styles.axisButtonTextActive]}>Z-axis</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.axisDescription}>
            {monitorAxis === 'x' && 'Left/Right tilt'}
            {monitorAxis === 'y' && 'Forward/Backward tilt'}
            {monitorAxis === 'z' && 'Up/Down movement'}
            {monitorAxis === 'all' && 'All directions'}
          </Text>
        </View>

        <View style={styles.sensitivityContainer}>
          <Text style={styles.label}>Movement Threshold: {sensitivity.toFixed(2)}</Text>
          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={styles.smallButton}
              onPress={() => setSensitivity(Math.max(0.01, sensitivity - 0.05))}
              disabled={isMonitoring}
            >
              <Text style={styles.smallButtonText}>More Sensitive</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.smallButton}
              onPress={() => setSensitivity(Math.min(1.0, sensitivity + 0.05))}
              disabled={isMonitoring}
            >
              <Text style={styles.smallButtonText}>Less Sensitive</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.sensitivityDescription}>
            {sensitivity <= 0.05 ? 'Very sensitive - small movements detected' : sensitivity <= 0.15 ? 'Normal sensitivity' : 'Less sensitive - larger movements needed'}
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.button, isMonitoring && styles.stopButton]}
          onPress={isMonitoring ? stopMonitoring : startMonitoring}
        >
          <Text style={styles.buttonText}>
            {isMonitoring ? 'Stop Monitoring' : 'Start Monitoring'}
          </Text>
        </TouchableOpacity>

        {isAlarming && (
          <TouchableOpacity
            style={[styles.button, styles.silenceButton]}
            onPress={stopAlarm}
          >
            <Text style={styles.buttonText}>Silence Alarm</Text>
          </TouchableOpacity>
        )}

          <Text style={styles.instructions}>
            {isMonitoring
              ? 'Keep your phone moving to prevent the alarm!'
              : 'Press Start to begin monitoring movement'}
          </Text>
        </ScrollView>
      </View>

      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1a1a1a',
  },
  flashOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    pointerEvents: 'none',
  },
  flashRed: {
    backgroundColor: 'rgba(255, 0, 0, 0.5)',
  },
  flashBlack: {
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
  },
  camera: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
  },
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    padding: 20,
    paddingTop: 80,
  },
  scrollView: {
    flex: 1,
    width: '100%',
  },
  scrollContent: {
    alignItems: 'center',
    paddingBottom: 40,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 40,
  },
  statusContainer: {
    alignItems: 'center',
    marginBottom: 20,
  },
  statusLabel: {
    fontSize: 16,
    color: '#999',
    marginBottom: 5,
  },
  statusText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#4CAF50',
  },
  alarmText: {
    color: '#f44336',
    fontSize: 32,
  },
  timerContainer: {
    alignItems: 'center',
    marginBottom: 30,
    padding: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 10,
    minWidth: 200,
  },
  timerLabel: {
    fontSize: 14,
    color: '#999',
    marginBottom: 5,
  },
  timerText: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#fff',
  },
  thresholdContainer: {
    alignItems: 'center',
    marginBottom: 30,
  },
  label: {
    fontSize: 16,
    color: '#fff',
    marginBottom: 10,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 15,
  },
  smallButton: {
    backgroundColor: '#555',
    padding: 10,
    borderRadius: 5,
    minWidth: 60,
    alignItems: 'center',
  },
  smallButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  presetLabel: {
    fontSize: 14,
    color: '#999',
    marginBottom: 10,
  },
  presetButton: {
    backgroundColor: '#2196F3',
    padding: 12,
    borderRadius: 8,
    minWidth: 80,
    alignItems: 'center',
  },
  presetButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  axisContainer: {
    alignItems: 'center',
    marginBottom: 25,
    width: '100%',
  },
  axisButtonRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  axisButton: {
    backgroundColor: '#333',
    padding: 10,
    borderRadius: 8,
    minWidth: 70,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#333',
  },
  axisButtonActive: {
    backgroundColor: '#9C27B0',
    borderColor: '#9C27B0',
  },
  axisButtonText: {
    color: '#999',
    fontSize: 14,
    fontWeight: 'bold',
  },
  axisButtonTextActive: {
    color: '#fff',
  },
  axisDescription: {
    fontSize: 12,
    color: '#999',
    fontStyle: 'italic',
  },
  sensitivityContainer: {
    alignItems: 'center',
    marginBottom: 25,
  },
  sensitivityDescription: {
    fontSize: 12,
    color: '#999',
    fontStyle: 'italic',
    marginTop: 5,
  },
  button: {
    backgroundColor: '#4CAF50',
    padding: 20,
    borderRadius: 10,
    minWidth: 250,
    alignItems: 'center',
    marginBottom: 15,
  },
  stopButton: {
    backgroundColor: '#ff9800',
  },
  silenceButton: {
    backgroundColor: '#f44336',
  },
  buttonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  instructions: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
    marginTop: 20,
    paddingHorizontal: 20,
  },
});

# Movement Detector App

An iPhone app that monitors accelerometer movement and triggers a loud alarm with flashing light when no movement is detected for a configurable period.

## Features

- Real-time accelerometer monitoring
- Configurable time threshold (default: 10 seconds)
- Loud alarm sound when no movement detected
- Camera flash strobing during alarm
- Visual countdown timer
- Simple, clean UI

## Quick Start

### 1. Install Expo Go on your iPhone

Download "Expo Go" from the App Store on your iPhone.

### 2. Start the development server

```bash
cd movement-detector
# npx expo start
npx expo start --tunnel
```

### 3. Scan the QR code

- A QR code will appear in your terminal
- Open the Camera app on your iPhone
- Point it at the QR code
- Tap the Expo Go notification that appears
- The app will load on your phone

### 4. Grant permissions

When the app loads, it will request:

- Camera permission (for flash)
- Microphone permission (for audio playback)

Tap "Allow" for both.

## How to Use

1. **Set the threshold**: Use the +5s and -5s buttons to adjust how long before the alarm triggers (minimum 5 seconds)

2. **Start monitoring**: Tap the green "Start Monitoring" button

3. **Keep moving**: Keep your phone moving to prevent the alarm from triggering

4. **Alarm triggers**: If you stop moving for the configured time:

   - The screen shows "ALARM!"
   - The camera flash starts strobing
   - A loud sound plays

5. **Stop the alarm**: Either move your phone or tap "Silence Alarm"

6. **Stop monitoring**: Tap "Stop Monitoring" to end the session

## Use Cases

- Anti-theft device (phone alerts if left stationary)
- Sleep prevention (keeps you moving)
- Activity reminder (alerts when you've been still too long)
- Fun challenge with friends

## Technical Details

- Built with React Native and Expo
- Uses expo-sensors for accelerometer data
- Polls accelerometer every 100ms
- Movement threshold: 0.1g normalized magnitude
- Flash strobes every 500ms during alarm

## Troubleshooting

**Flash not working?**

- Make sure you granted camera permission
- Try restarting the app

**Sound not playing?**

- Make sure you granted audio permission
- Check your phone is not on silent mode
- The app configures audio to play even in silent mode, but may need testing

**App not loading?**

- Make sure your phone and computer are on the same WiFi network
- Try running `npx expo start --tunnel` instead

## Building for Production (Optional)

To build a standalone app you can install permanently:

```bash
# Install EAS CLI
npm install -g eas-cli

# Login to Expo
eas login

# Build for iOS
eas build --platform ios
```

This will create an IPA file you can install via TestFlight or ad-hoc distribution.

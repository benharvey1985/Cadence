<!-- generated-by: gsd-doc-writer -->

# @cadence/mobile

React Native mobile application for the Cadence running training platform. Built with Expo SDK 55, Expo Router 4, and WatermelonDB for offline-first operation.

Part of the [Cadence](https://github.com/benharvey1985/Cadence) monorepo.

## Installation

This package is private and not published to npm. It is installed as part of the monorepo workspace:

```bash
npm install
```

## Usage

### Development

```bash
npx expo start
```

Launches the Expo dev server. From there:

- Press `i` to open iOS simulator
- Press `a` to open Android emulator
- Scan QR code with Expo Go on a physical device

### Platform-specific

```bash
npx expo start --ios      # Start and open iOS simulator
npx expo start --android   # Start and open Android emulator
```

## API Summary

The app provides an offline-first training experience:

- **Dashboard tab** — Mileage, pace trends, streak tracking (Victory Native charts)
- **Weekly view tab** — Plan schedule with inline done/skip controls
- **Workout logging tab** — Date, distance, duration, effort, notes, heart rate, elevation, weather
- **Activity feed tab** — Friends' recent workouts with privacy filtering
- **Social tab** — Clubs listing + friends list
- **Messages tab** — Inbox and direct message threads
- **Offline sync** — WatermelonDB local SQLite with push/pull sync to backend
- **Auth** — SecureStore token storage with automatic refresh on 401

## Testing

```bash
npm run typecheck   # Type-check without emitting files
```

No test framework is currently configured for the mobile package.

import { Redirect } from 'expo-router';

export default function Index() {
  // Root index redirects to the tabs or login (handled by AuthGuard in _layout)
  return <Redirect href="/(tabs)/weekly" />;
}

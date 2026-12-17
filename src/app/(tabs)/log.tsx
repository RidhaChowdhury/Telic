import { Redirect } from 'expo-router';

/** Placeholder route for the center tab. Its button opens /add; if reached directly, go back to Today. */
export default function LogTab() {
  return <Redirect href="/" />;
}

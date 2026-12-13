import { Redirect } from 'expo-router';

/** The map had a tab of its own before it moved under the list of buses; old links still lead here. */
export default function OldMapLink() {
  return <Redirect href="/" />;
}

import { StatusBar } from "expo-status-bar";
import { AuthProvider } from "./src/auth/AuthContext";
import RootNavigator from "./src/navigation/RootNavigator";
import { useTheme } from "./src/theme";

// The status bar icons (clock, battery) must contrast with the background:
// light icons on the dark theme, dark icons on the light theme.
function ThemedStatusBar() {
  const { scheme } = useTheme();
  return <StatusBar style={scheme === "dark" ? "light" : "dark"} />;
}

export default function App() {
  return (
    // AuthProvider holds the logged-in user; every screen below can call useAuth()
    <AuthProvider>
      <RootNavigator />
      <ThemedStatusBar />
    </AuthProvider>
  );
}

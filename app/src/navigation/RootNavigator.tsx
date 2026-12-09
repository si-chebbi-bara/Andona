import { ActivityIndicator, View } from "react-native";
import { DarkTheme, DefaultTheme, NavigationContainer, Theme } from "@react-navigation/native";
import { useAuth } from "../auth/AuthContext";
import { Colors, Scheme, useTheme } from "../theme";
import AdminTabs from "./AdminTabs";
import AuthStack from "./AuthStack";
import UserTabs from "./UserTabs";

// React Navigation's own theme (headers, tab bar, page background), with our colors on top
function navigationTheme(colors: Colors, scheme: Scheme): Theme {
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      background: colors.background,
      card: colors.surface, // header and tab bar background
      text: colors.text,
      border: colors.border,
      primary: colors.accent,
    },
  };
}

// Chooses what to show from the login state:
//   checking the saved token -> spinner
//   nobody logged in         -> Login / Register
//   role ADMIN               -> admin tabs
//   anyone else              -> learner tabs
// When `user` changes (login, logout, ban), this re-renders and swaps the navigator.
export default function RootNavigator() {
  const { user, loading } = useAuth();
  const { colors, scheme } = useTheme();

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <NavigationContainer theme={navigationTheme(colors, scheme)}>
      {!user ? <AuthStack /> : user.role === "ADMIN" ? <AdminTabs /> : <UserTabs />}
    </NavigationContainer>
  );
}

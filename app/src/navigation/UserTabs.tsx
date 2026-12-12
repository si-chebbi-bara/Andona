import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import ChatScreen from "../screens/ChatScreen";
import SettingsScreen from "../screens/SettingsScreen";
import { useI18n } from "../i18n";
import { useTabAnimation } from "../motion";
import { useTheme } from "../theme";
import LearnStack from "./LearnStack";
import { tabIcon } from "./tabIcon";
import type { UserTabParamList } from "./types";

const Tab = createBottomTabNavigator<UserTabParamList>();

// Bottom tabs of a learner (role USER)
export default function UserTabs() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const animation = useTabAnimation(); // slight shift between tabs, or none with reduced motion

  return (
    <Tab.Navigator
      screenOptions={{
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        // Hide the tab bar while typing, so the chat input sits right above the keyboard
        tabBarHideOnKeyboard: true,
        animation,
      }}
    >
      <Tab.Screen
        name="Chat"
        component={ChatScreen}
        options={{ title: t("chat.title"), tabBarLabel: t("tabs.chat"), tabBarIcon: tabIcon("chatbubbles-outline") }}
      />
      <Tab.Screen
        name="Learn"
        component={LearnStack}
        // The stack inside draws its own header (with the back arrow), so the tab hides its one.
        // Lessons + the role-play coach live here (the coach is a card on the lesson path).
        options={{ title: t("tabs.learn"), headerShown: false, tabBarIcon: tabIcon("school-outline") }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ title: t("tabs.settings"), tabBarIcon: tabIcon("settings-outline") }}
      />
    </Tab.Navigator>
  );
}

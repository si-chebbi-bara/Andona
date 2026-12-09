import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import ChatScreen from "../screens/ChatScreen";
import SettingsScreen from "../screens/SettingsScreen";
import { useI18n } from "../i18n";
import { useTheme } from "../theme";
import CoachStack from "./CoachStack";
import { tabIcon } from "./tabIcon";
import type { UserTabParamList } from "./types";

const Tab = createBottomTabNavigator<UserTabParamList>();

// Bottom tabs of a learner (role USER)
export default function UserTabs() {
  const { t } = useI18n();
  const { colors } = useTheme();

  return (
    <Tab.Navigator
      screenOptions={{
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        // Hide the tab bar while typing, so the chat input sits right above the keyboard
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tab.Screen
        name="Chat"
        component={ChatScreen}
        options={{ title: t("chat.title"), tabBarLabel: t("tabs.chat"), tabBarIcon: tabIcon("chatbubbles-outline") }}
      />
      <Tab.Screen
        name="Coach"
        component={CoachStack}
        // The stack inside draws its own header (with the back arrow), so the tab hides its one
        options={{ title: t("tabs.coach"), headerShown: false, tabBarIcon: tabIcon("school-outline") }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ title: t("tabs.settings"), tabBarIcon: tabIcon("settings-outline") }}
      />
    </Tab.Navigator>
  );
}

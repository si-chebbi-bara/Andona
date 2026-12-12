import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import ChatScreen from "../screens/ChatScreen";
import SettingsScreen from "../screens/SettingsScreen";
import ScenariosScreen from "../screens/admin/ScenariosScreen";
import UsersScreen from "../screens/admin/UsersScreen";
import { useI18n } from "../i18n";
import { useTabAnimation } from "../motion";
import { useTheme } from "../theme";
import AdminLessonStack from "./AdminLessonStack";
import { tabIcon } from "./tabIcon";
import type { AdminTabParamList } from "./types";

const Tab = createBottomTabNavigator<AdminTabParamList>();

// Bottom tabs of an administrator (role ADMIN). The server checks the role
// again on every /admin request, so hiding tabs is only for comfort, not security.
export default function AdminTabs() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const animation = useTabAnimation(); // slight shift between tabs, or none with reduced motion

  return (
    <Tab.Navigator
      screenOptions={{
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarHideOnKeyboard: true,
        animation,
      }}
    >
      <Tab.Screen
        name="Users"
        component={UsersScreen}
        options={{ title: t("tabs.users"), tabBarIcon: tabIcon("people-outline") }}
      />
      <Tab.Screen
        name="Lessons"
        component={AdminLessonStack}
        // The stack inside draws its own header (with the back arrow from a lesson)
        options={{ title: t("tabs.lessons"), headerShown: false, tabBarIcon: tabIcon("book-outline") }}
      />
      <Tab.Screen
        name="Scenarios"
        component={ScenariosScreen}
        options={{ title: t("tabs.scenarios"), tabBarIcon: tabIcon("albums-outline") }}
      />
      <Tab.Screen
        name="Chat"
        component={ChatScreen}
        options={{ title: t("chat.title"), tabBarLabel: t("tabs.chat"), tabBarIcon: tabIcon("chatbubbles-outline") }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ title: t("tabs.settings"), tabBarIcon: tabIcon("settings-outline") }}
      />
    </Tab.Navigator>
  );
}

import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import ChatScreen from "../screens/ChatScreen";
import SettingsScreen from "../screens/SettingsScreen";
import ScenariosScreen from "../screens/admin/ScenariosScreen";
import UsersScreen from "../screens/admin/UsersScreen";
import { useI18n } from "../i18n";
import { useTheme } from "../theme";
import { tabIcon } from "./tabIcon";
import type { AdminTabParamList } from "./types";

const Tab = createBottomTabNavigator<AdminTabParamList>();

// Bottom tabs of an administrator (role ADMIN). The server checks the role
// again on every /admin request, so hiding tabs is only for comfort, not security.
export default function AdminTabs() {
  const { t } = useI18n();
  const { colors } = useTheme();

  return (
    <Tab.Navigator
      screenOptions={{
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tab.Screen
        name="Users"
        component={UsersScreen}
        options={{ title: t("tabs.users"), tabBarIcon: tabIcon("people-outline") }}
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

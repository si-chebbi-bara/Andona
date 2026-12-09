import { createNativeStackNavigator, NativeStackScreenProps } from "@react-navigation/native-stack";
import ChatScreen from "../screens/ChatScreen";
import CoachScreen from "../screens/CoachScreen";
import { useI18n } from "../i18n";
import type { CoachStackParamList } from "./types";

const Stack = createNativeStackNavigator<CoachStackParamList>();

// The role-play chat: the same ChatScreen as the Chat tab, given the chosen scenario.
function CoachChat({ route }: NativeStackScreenProps<CoachStackParamList, "CoachChat">) {
  return <ChatScreen scenario={route.params.scenario} />;
}

// A stack inside the Coach tab: the scenario list, then the chat pushed on top
// (with a back arrow to the list). The tab bar stays visible below both.
export default function CoachStack() {
  const { t } = useI18n();
  return (
    <Stack.Navigator>
      <Stack.Screen name="ScenarioList" component={CoachScreen} options={{ title: t("tabs.coach") }} />
      <Stack.Screen
        name="CoachChat"
        component={CoachChat}
        options={({ route }) => ({ title: route.params.scenario.title })}
      />
    </Stack.Navigator>
  );
}

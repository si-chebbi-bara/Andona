import { createNativeStackNavigator, NativeStackScreenProps } from "@react-navigation/native-stack";
import ChatScreen from "../screens/ChatScreen";
import CoachScreen from "../screens/CoachScreen";
import LessonPathScreen from "../screens/LessonPathScreen";
import LessonScreen from "../screens/LessonScreen";
import LessonResultScreen from "../screens/LessonResultScreen";
import { useI18n } from "../i18n";
import { DURATION, useStackAnimation } from "../motion";
import type { LearnStackParamList } from "./types";

const Stack = createNativeStackNavigator<LearnStackParamList>();

// The role-play chat: the same ChatScreen as the Chat tab, given the chosen scenario.
function CoachChat({ route }: NativeStackScreenProps<LearnStackParamList, "CoachChat">) {
  return <ChatScreen scenario={route.params.scenario} />;
}

// A stack inside the Learn tab. The lesson path is the first screen; a lesson, its result,
// and the role-play screens are pushed on top (with a back arrow). The tab bar stays below.
export default function LearnStack() {
  const { t } = useI18n();
  const animation = useStackAnimation(); // short fade, or none with reduced motion
  return (
    <Stack.Navigator screenOptions={{ animation, animationDuration: DURATION }}>
      <Stack.Screen name="LessonPath" component={LessonPathScreen} options={{ title: t("learn.title") }} />
      <Stack.Screen name="Lesson" component={LessonScreen} options={({ route }) => ({ title: route.params.title })} />
      {/* No back arrow on the result: "Continue" or "Try again" decide where to go */}
      <Stack.Screen
        name="LessonResult"
        component={LessonResultScreen}
        options={{ title: t("result.title"), headerBackVisible: false, gestureEnabled: false }}
      />
      <Stack.Screen name="ScenarioList" component={CoachScreen} options={{ title: t("tabs.coach") }} />
      <Stack.Screen
        name="CoachChat"
        component={CoachChat}
        options={({ route }) => ({ title: route.params.scenario.title })}
      />
    </Stack.Navigator>
  );
}

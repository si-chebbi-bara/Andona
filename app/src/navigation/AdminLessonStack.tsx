import { createNativeStackNavigator } from "@react-navigation/native-stack";
import LessonsScreen from "../screens/admin/LessonsScreen";
import LessonDetailScreen from "../screens/admin/LessonDetailScreen";
import { useI18n } from "../i18n";
import { DURATION, useStackAnimation } from "../motion";
import type { AdminLessonStackParamList } from "./types";

const Stack = createNativeStackNavigator<AdminLessonStackParamList>();

// A stack inside the admin's Lessons tab: the list, then one lesson pushed on top
export default function AdminLessonStack() {
  const { t } = useI18n();
  const animation = useStackAnimation(); // short fade, or none with reduced motion
  return (
    <Stack.Navigator screenOptions={{ animation, animationDuration: DURATION }}>
      <Stack.Screen name="LessonList" component={LessonsScreen} options={{ title: t("tabs.lessons") }} />
      <Stack.Screen name="LessonDetail" component={LessonDetailScreen} options={({ route }) => ({ title: route.params.title })} />
    </Stack.Navigator>
  );
}

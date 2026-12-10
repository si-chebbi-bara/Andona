import { createNativeStackNavigator } from "@react-navigation/native-stack";
import LessonsScreen from "../screens/admin/LessonsScreen";
import LessonDetailScreen from "../screens/admin/LessonDetailScreen";
import { useI18n } from "../i18n";
import type { AdminLessonStackParamList } from "./types";

const Stack = createNativeStackNavigator<AdminLessonStackParamList>();

// A stack inside the admin's Lessons tab: the list, then one lesson pushed on top
export default function AdminLessonStack() {
  const { t } = useI18n();
  return (
    <Stack.Navigator>
      <Stack.Screen name="LessonList" component={LessonsScreen} options={{ title: t("tabs.lessons") }} />
      <Stack.Screen name="LessonDetail" component={LessonDetailScreen} options={({ route }) => ({ title: route.params.title })} />
    </Stack.Navigator>
  );
}

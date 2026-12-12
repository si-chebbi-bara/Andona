import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { DURATION, useStackAnimation } from "../motion";
import LoginScreen from "../screens/LoginScreen";
import RegisterScreen from "../screens/RegisterScreen";
import type { AuthStackParamList } from "./types";

const Stack = createNativeStackNavigator<AuthStackParamList>();

// Shown when nobody is logged in: Login, and Register pushed on top of it.
// No header: the screens have their own big titles.
export default function AuthStack() {
  const animation = useStackAnimation(); // short fade, or none with reduced motion
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, animation, animationDuration: DURATION }}>
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="Register" component={RegisterScreen} />
    </Stack.Navigator>
  );
}

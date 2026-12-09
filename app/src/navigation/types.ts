// The screens of each navigator and the params they take (undefined = no params).
import type { NavigatorScreenParams } from "@react-navigation/native";
import type { Scenario } from "../api";

// Shown when nobody is logged in
export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
};

// Bottom tabs for a learner (role USER)
export type UserTabParamList = {
  Chat: undefined;
  Coach: NavigatorScreenParams<CoachStackParamList> | undefined; // a stack inside the tab
  Settings: undefined;
};

// Bottom tabs for an administrator (role ADMIN)
export type AdminTabParamList = {
  Users: undefined;
  Scenarios: undefined;
  Chat: undefined;
  Settings: undefined;
};

// The stack inside the Coach tab: the scenario list, then the role-play chat
export type CoachStackParamList = {
  ScenarioList: undefined;
  CoachChat: { scenario: Scenario }; // the scenario to play (small, so passed whole)
};

// The screens of each navigator and the params they take (undefined = no params).
import type { NavigatorScreenParams } from "@react-navigation/native";
import type { AttemptStatus, LessonResult, Scenario } from "../api";

// Shown when nobody is logged in
export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
};

// Bottom tabs for a learner (role USER)
export type UserTabParamList = {
  Chat: undefined;
  Learn: NavigatorScreenParams<LearnStackParamList> | undefined; // a stack inside the tab
  Settings: undefined;
};

// Bottom tabs for an administrator (role ADMIN)
export type AdminTabParamList = {
  Users: undefined;
  Lessons: NavigatorScreenParams<AdminLessonStackParamList> | undefined;
  Scenarios: undefined;
  Chat: undefined;
  Settings: undefined;
};

// The stack inside the Learn tab:
//  - the lesson path -> a lesson -> its result
//  - the "Practise with Andona" card -> the role-play list -> the role-play chat
export type LearnStackParamList = {
  LessonPath: undefined;
  Lesson: { lessonId: number; title: string };
  LessonResult: {
    lessonId: number;
    title: string;
    status: Exclude<AttemptStatus, "IN_PROGRESS">;
    result: LessonResult; // computed by the server
  };
  ScenarioList: undefined;
  CoachChat: { scenario: Scenario }; // the scenario to play (small, so passed whole)
};

// The stack inside the admin's Lessons tab: the list, then one lesson's exercises
export type AdminLessonStackParamList = {
  LessonList: undefined;
  LessonDetail: { lessonId: number; title: string };
};

// The screens of each navigator and the params they take (none for now).

// Shown when nobody is logged in
export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
};

// Bottom tabs for a learner (role USER)
export type UserTabParamList = {
  Chat: undefined;
  Coach: undefined;
  Settings: undefined;
};

// Bottom tabs for an administrator (role ADMIN)
export type AdminTabParamList = {
  Users: undefined;
  Scenarios: undefined;
  Chat: undefined;
  Settings: undefined;
};
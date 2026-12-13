const signupUserIntoDB = async (payload: {
  email: string;
  password: string;
}) => {
  const { email, password } = payload;
};

export const authService = {
  signupUserIntoDB,
};

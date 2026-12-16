import * as SecureStore from 'expo-secure-store';

const ACCESS_TOKEN_KEY = 'speakmate_access_token';
const REFRESH_TOKEN_KEY = 'speakmate_refresh_token';
const CURRENT_USER_ID_KEY = 'speakmate_current_user_id';

export async function saveAuthTokens(
  accessToken: string,
  refreshToken: string,
  userId: string
): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken),
    SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken),
    SecureStore.setItemAsync(CURRENT_USER_ID_KEY, userId),
  ]);
}

export async function getAccessToken(): Promise<string | null> {
  return SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
}

export async function getRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

export async function getStoredUserId(): Promise<string | null> {
  return SecureStore.getItemAsync(CURRENT_USER_ID_KEY);
}

export async function clearAuthTokens(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    SecureStore.deleteItemAsync(CURRENT_USER_ID_KEY),
  ]);
}

import * as SecureStore from "expo-secure-store";
const KEY = "beme.openrouter.key";
export const secureKey = {
  read: () => SecureStore.getItemAsync(KEY),
  save: (value: string) =>
    SecureStore.setItemAsync(KEY, value.trim(), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    }),
  delete: () => SecureStore.deleteItemAsync(KEY),
};
// Non-personal installation marker: clearing journal data must not silently reseed it.
export const historyImportReceipt = {
  read: () => SecureStore.getItemAsync("beme.history-import.receipt"),
  save: (datasetId: string) =>
    SecureStore.setItemAsync("beme.history-import.receipt", datasetId),
};

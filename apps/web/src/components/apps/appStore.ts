import { create } from "zustand";

import type { AppId } from "./appCatalog";

export type AppDialog = { readonly kind: "connect" | "manage"; readonly app: AppId };

export const useAppStore = create<{ readonly dialog: AppDialog | null }>(() => ({ dialog: null }));

export const openAppDialog = (dialog: AppDialog) => useAppStore.setState({ dialog });
export const closeAppDialog = () => useAppStore.setState({ dialog: null });

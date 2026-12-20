export const signOut = async () => {};
export const signIn = async () => ({ ok: false });
export const getSession = async () => null;
export const useSession = () => ({ data: null, status: "unauthenticated", update: async () => null });
export const SessionProvider = ({ children }: { children: unknown }) => children;

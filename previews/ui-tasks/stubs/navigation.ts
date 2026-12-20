const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
export const useRouter = () => router;
export const usePathname = () => "/";
const params = new URLSearchParams();
export const useSearchParams = () => params;
export const useParams = () => ({});
export const redirect = () => {};
export const notFound = () => {};

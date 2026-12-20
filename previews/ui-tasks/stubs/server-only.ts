/** Server modules that the browser bundle never runs. */
const unavailable = () => { throw new Error("Not available in the preview."); };
export const createHash = unavailable, randomUUID = () => crypto.randomUUID(), randomBytes = unavailable, getServerSession = async () => null;
export default {};

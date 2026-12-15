// Supabase Auth calls this function before it creates a user, as its Before User Created hook. Settings
// come from the project's secrets, read once here; what an answer means is hook.ts's.
import { handler, readSettings } from './hook.ts';

Deno.serve(handler(readSettings((name) => Deno.env.get(name))));

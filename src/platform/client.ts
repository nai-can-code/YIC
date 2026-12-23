import { isDemoWorkspace } from "./demo";
export { isDemoWorkspace } from "./demo";
import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const supabase =
  url && key
    ? createClient(url, key, {
        auth: {
          flowType: "pkce",
          detectSessionInUrl: true,
          persistSession: true,
          autoRefreshToken: true,
        },
      })
    : null;
export function client() {
  if (isDemoWorkspace()) throw new Error("Demo workspaces use sample data.");
  if (!supabase) throw new Error("YIC sign-in is not connected yet.");
  return supabase;
}
export const workspacePath = (path: string) =>
  isDemoWorkspace() ? "/preview" + path : path;
export async function rpc<T>(
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  if (isDemoWorkspace())
    return (await import("./preview-data")).previewRpc(
      name,
      args,
    ) as Promise<T>;
  const { data, error } = await client().rpc(name, args);
  if (error) throw error;
  return data as T;
}
export async function latestProject(teamId: string) {
  if (isDemoWorkspace())
    return (await import("./preview-data")).previewProject(teamId);
  const { data, error } = await client()
    .from("projects")
    .select("*")
    .eq("team_id", teamId)
    .single();
  if (error) throw error;
  return data;
}
export async function uploadPresentation(
  eventId: string,
  teamId: string,
  file: File,
) {
  if (isDemoWorkspace())
    return (await import("./preview-data")).previewUpload(file);
  const artifact = await rpc<{ id: string; path: string }>("prepare_artifact", {
    p_event: eventId,
    p_team: teamId,
    p_name: file.name,
    p_size: file.size,
  });
  const { error } = await client()
    .storage.from("presentations")
    .upload(artifact.path, file, {
      contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      upsert: false,
    });
  if (error) throw error;
  await rpc("register_artifact", { p_id: artifact.id });
  return artifact.id;
}
export async function presentationDownload(artifactId: string, zip = false) {
  if (isDemoWorkspace())
    return (await import("./preview-data")).previewDownload(artifactId);
  const { data, error } = await client()
    .from("artifacts")
    .select("path")
    .eq("id", artifactId)
    .single();
  if (error) throw error;
  const signed = await client()
    .storage.from(zip ? "project-zips" : "presentations")
    .createSignedUrl(data.path, 120, zip ? { download: "project.zip" } : data.path.endsWith(".pptx") ? { download: "presentation.pptx" } : {});
  if (signed.error) throw signed.error;
  return signed.data.signedUrl;
}
export const errorMessage = (e: unknown) =>
  e && typeof e === "object" && "message" in e
    ? String(e.message)
    : "Something went wrong. Please try again.";
export function clearRecovery(userId: string) {
  try {
    for (const key of Object.keys(localStorage))
      if (
        key.startsWith(`yic-review:${userId}:`) ||
        key.startsWith(`yic-project:${userId}:`)
      )
        localStorage.removeItem(key);
  } catch {
    /* Storage may be unavailable in private browsing. */
  }
}

export async function uploadZip(
  eventId: string,
  teamId: string,
  file: File,
  progress: (percent: number) => void,
) {
  if (
    !/\.zip$/i.test(file.name) ||
    file.size > 50 * 1024 * 1024 ||
    file.size < 22
  )
    throw new Error("Choose a ZIP up to 50 MB.");
  if ((await file.slice(0, 4).text()) !== "PK\x03\x04")
    throw new Error("Choose a nonempty ZIP archive.");
  if (isDemoWorkspace())
    return (await import("./preview-data")).previewUpload(file);
  const { Upload } = await import("tus-js-client");
  const artifact = await rpc<{ id: string; path: string }>("prepare_artifact", {
    p_event: eventId,
    p_team: teamId,
    p_name: file.name,
    p_size: file.size,
  });
  const {
    data: { session },
  } = await client().auth.getSession();
  if (!session) throw new Error("Sign in again before uploading.");
  const endpoint = new URL("/storage/v1/upload/resumable", url);
  endpoint.hostname = endpoint.hostname.replace(
    /^([^.]+)\.supabase\.co$/,
    "$1.storage.supabase.co",
  );
  await new Promise<void>((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: endpoint.href,
      headers: { authorization: "Bearer " + session.access_token, apikey: key },
      metadata: {
        bucketName: "project-zips",
        objectName: artifact.path,
        contentType: "application/zip",
        cacheControl: "3600",
      },
      chunkSize: 6 * 1024 * 1024,
      retryDelays: [0, 1000, 3000, 5000, 10000],
      storeFingerprintForResuming: false,
      onProgress: (sent, total) =>
        progress(Math.min(99, Math.floor((100 * sent) / total))),
      onError: () =>
        reject(
          new Error(
            "ZIP upload interrupted. Check your connection and try again.",
          ),
        ),
      onSuccess: () => resolve(),
    });
    upload.start();
  });
  await rpc("register_artifact", { p_id: artifact.id });
  return artifact.id;
}

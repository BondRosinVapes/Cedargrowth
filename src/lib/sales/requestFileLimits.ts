// Limits for files dropped into a portal request. Shared by the browser box
// and the server route, so this file holds constants only.

// One file per upload call. Base64 adds a third, so 3 MB keeps the call under
// the host's 4.5 MB body cap.
export const FILE_MAX_BYTES = 3 * 1024 * 1024;
export const FILES_PER_REQUEST = 10;

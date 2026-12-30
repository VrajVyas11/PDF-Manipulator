import { LOAD_ERROR, isLoadError, loadErrorNote } from "./loadError";

export function describePdfError(error) {
  if (isLoadError(error)) return `${LOAD_ERROR} ${loadErrorNote()}`;
  // The editor engine marks its errors with `password` instead of a name.
  if (error?.name === "PasswordException" || error?.password)
    return "This PDF is password-protected. Remove the password and try again.";
  if (error?.name === "InvalidPDFException" || error?.name === "MissingPDFException")
    return "This file is damaged or is not a real PDF.";
  return null;
}

export const isPdfFile = (file) =>
  file.type === "application/pdf" || /\.pdf$/i.test(file.name);

export const formatSize = (bytes) =>
  bytes < 1024 * 1024
    ? `${Math.max(bytes / 1024, 0.1).toFixed(1)} KB`
    : `${(bytes / 1024 / 1024).toFixed(2)} MB`;

export class BadRequest extends Error {
  override name = "BadRequest";
}
export class NotFound extends Error {
  override name = "NotFound";
}
export class Conflict extends Error {
  override name = "Conflict";
}

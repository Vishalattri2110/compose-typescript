/** What the plugin makes of `import hills from "./hills.jpg?picture"`. No import or export up here: only then it counts for every file of an app. */
declare module "*?picture" {
  const picture: import("compose-typescript").PictureFile;
  export default picture;
}

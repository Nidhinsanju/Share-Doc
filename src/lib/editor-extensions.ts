import StarterKit from "@tiptap/starter-kit";

/**
 * One extension list shared by the browser editor, the server-side importer
 * and the server-side validator, so all three agree on what a document can contain.
 */
export const documentExtensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    link: { openOnClick: false, autolink: true },
  }),
];

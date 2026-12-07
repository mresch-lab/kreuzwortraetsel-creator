import { Editor } from './ui/editor';

const $ = <T extends Element>(sel: string) => document.querySelector<T>(sel)!;

const editor = new Editor({
  workspace: $('.workspace'),
  canvas: $('#canvas'),
  svg: $('#board'),
  world: $('#world'),
  clueEditor: $('#clue-editor'),
  clueInput: $('#clue-input'),
  clueHint: $('#clue-hint'),
  status: $('#status'),
  stats: $('#stats'),
  zoomLabel: $('#zoom-label'),
  panel: $('#panel'),
  progress: $('#progress'),
  helpersMenu: $('#helpers-menu'),
  suggest: $('#suggest'),
  sizeDialog: $('#size-dialog'),
  fileInput: $('#file-input'),
});

// für Tests und Experimente in der Browser-Konsole
(window as unknown as { editor: Editor }).editor = editor;

import { Task } from '@embedpdf/models';
import { AnnotationPluginPackage } from '@embedpdf/plugin-annotation/react';

const COMMITTED = 'ANNOTATION/COMMIT';
const PURGE = 'ANNOTATION/PURGE_ANNOTATION';

/** The state of a mark after a save that started with it as `was`. */
const afterSave = (mark, was) => {
  if (mark === was) return mark.commitState === 'deleted' ? mark : { ...mark, commitState: 'synced' };
  // It changed during the save and is in the PDF already, so it must not be created a second time.
  if (mark.commitState === 'new' && was && was.commitState !== 'deleted') return { ...mark, commitState: 'dirty' };
  return mark;
};

const reducer = (state, action, ...rest) => {
  if (action.type === COMMITTED && action.saved) {
    const byUid = Object.fromEntries(Object.entries(state.byUid).map(([uid, mark]) => [uid, afterSave(mark, action.saved[uid])]));
    const hasPendingChanges = Object.entries(state.byUid).some(([uid, mark]) => mark !== action.saved[uid] && mark.commitState !== 'synced');
    return { ...state, byUid, hasPendingChanges };
  }
  // Undo can bring a mark back while its removal is being saved.
  if (action.type === PURGE && state.byUid[action.payload.uid]?.commitState !== 'deleted') return state;
  return AnnotationPluginPackage.reducer(state, action, ...rest);
};

/**
 * The annotation plugin with one save at a time. The original starts a save for every change, also while
 * one is running, and then writes the same new mark to the PDF again.
 */
const create = (registry, config) => {
  const plugin = AnnotationPluginPackage.create(registry, config);
  const { commit, dispatch, updateAnnotation } = plugin;
  let saved;
  let running = null;

  plugin.dispatch = (action) => dispatch.call(plugin, action.type === COMMITTED ? { ...action, saved } : action);

  plugin.commit = () => {
    if (running) return running;
    if (!plugin.state.hasPendingChanges) return commit.call(plugin);
    const task = new Task();
    running = task;
    const finish = () => {
      running = null;
      task.resolve(true);
    };
    const save = () => {
      saved = plugin.state.byUid;
      commit.call(plugin).wait(() => (plugin.state.hasPendingChanges ? save() : finish()), finish);
    };
    save();
    return task;
  };

  // Without this, a patch that changes nothing becomes a step in the undo history.
  plugin.updateAnnotation = (pageIndex, id, patch) => {
    const mark = plugin.state.byUid[id];
    if (!mark || mark.commitState === 'deleted') return;
    if (Object.keys(patch).every((key) => Object.is(patch[key], mark.object[key]))) return;
    updateAnnotation.call(plugin, pageIndex, id, patch);
  };

  return plugin;
};

export const AnnotationPackage = { ...AnnotationPluginPackage, reducer, create };

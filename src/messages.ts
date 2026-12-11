import { type Command, type Component, UiSchema } from "@effect/ui";
import { Schema } from "effect";

import { FieldDef } from "./domain/fields";
import { RouteSchema } from "./web/routes";
import { TemplateReport, TemplateSummary } from "./web/types";
import { Accent, ControlSize, Font, IconLibrary, Look, Theme } from "./web/theme";
import { StylePreset } from "./web/style";
import { RunnerDataSchema } from "./web/features/session/runner";
import {
  ActiveSessionSummary,
  GridStateSchema,
  HistorySessionDetail,
  HistorySessionSummary,
  StoreList,
} from "./app/model";

// Central flat Message union. Payload schemas are grouped by feature;
// root-model handlers are composed by src/app/update.ts.

export const Message = UiSchema.TaggedEnum({
  AgentRequest: {
    requestId: Schema.String,
    action: Schema.Unknown,
    confirmationVersion: Schema.optionalKey(Schema.Finite),
  },
  // ── Storage ────────────────────────────────────────────────────────────
  StoreOpened: { storageMode: Schema.Literals(["persisted", "in-memory"]) },
  StoreUnavailable: {},
  ClickedRetryStore: {},
  AcknowledgedMemoryStorage: {},

  // ── Routing ────────────────────────────────────────────────────────────
  GotRoute: { route: RouteSchema },
  /** A same-document link was followed; `url` is its href (the hash route). */
  ClickedLink: { url: Schema.String },
  /** A sheet was shown or released; the page model already owns whether it is open. */
  SelectedTheme: { theme: Theme },
  CompletedSaveTheme: { theme: Theme, saved: Schema.Boolean },
  ChangedSystemColorScheme: { prefersDark: Schema.Boolean },
  CompletedApplyColorScheme: {},
  AppUpdateReady: {},
  ClickedApplyUpdate: {},
  SelectedStyle: { style: StylePreset },
  CompletedSaveStyle: {
    style: StylePreset,
    appliedStyle: StylePreset,
    saved: Schema.Boolean,
    loadFailed: Schema.Boolean,
  },
  SelectedFont: { font: Font },
  CompletedSaveFont: { font: Font, saved: Schema.Boolean },
  SelectedIconLibrary: { library: IconLibrary },
  CompletedSaveIconLibrary: { library: IconLibrary, saved: Schema.Boolean },
  SelectedAccent: { accent: Accent },
  CompletedSaveAccent: { accent: Accent, saved: Schema.Boolean },
  OpenedAccentPicker: {},
  ChangedAccentDraft: { colour: Schema.String },
  ConfirmedAccentPicker: {},
  CanceledAccentPicker: {},
  SelectedLook: { look: Look },
  CompletedSaveLook: { look: Look, saved: Schema.Boolean },
  ChangedGrid: { grid: Schema.Literals(["history", "templates"]), state: GridStateSchema },
  SelectedControlSize: { controlSize: ControlSize },
  CompletedSaveControlSize: { controlSize: ControlSize, saved: Schema.Boolean },
  /** Writes have stayed unconfirmed long enough that saving looks stuck (or recovered). */
  SaveStalled: { stalled: Schema.Boolean },
  ClickedDownloadBackup: {},
  ClickedResetStorage: {},
  CanceledResetStorage: {},
  ConfirmedResetStorage: {},
  SucceededDownloadBackup: { filename: Schema.String },
  /** A backup file was chosen in Settings; its text is read by RestoreBackup. */
  ChoseBackupFile: {},
  SucceededRestoreBackup: {
    templates: Schema.Finite,
    sessions: Schema.Finite,
    skipped: Schema.Finite,
  },
  FailedBackup: { error: Schema.String },

  // ── Templates ──────────────────────────────────────────────────────────
  GotTemplates: { templates: Schema.Array(TemplateSummary) },
  ClickedNewTemplate: {},
  ChangedNewName: { text: Schema.String },
  ConfirmedCreateTemplate: {},
  CanceledCreateTemplate: {},
  SucceededCreateTemplate: {},
  ClickedTemplateRow: { id: Schema.String },
  ClickedSetDefaultTemplate: { id: Schema.String },
  ClickedDuplicateTemplate: { id: Schema.String },
  SucceededDuplicateTemplate: { id: Schema.String },
  RequestedDeleteTemplate: { id: Schema.String, name: Schema.String },
  CanceledDeleteTemplate: {},
  ConfirmedDeleteTemplate: {},
  SucceededSetDefaultTemplate: {},
  SucceededDeleteTemplate: {},
  FailedTemplateOp: { error: Schema.String },
  SucceededEnsureTemplatesSeeded: {},
  OpenedTemplateActions: { id: Schema.String },
  ClosedTemplateActions: {},
  ClickedStartTemplateSession: { id: Schema.String },
  OpenedTemplateReport: { id: Schema.String },
  ClosedTemplateReport: {},
  GotTemplateReport: { report: TemplateReport },
  /** Reading a template's report failed; its sheet shows the failure. */
  FailedTemplateReport: { templateId: Schema.String },
  ClickedAddSampleTemplates: {},
  SucceededAddSampleTemplates: {},

  // ── Template editor ─────────────────────────────────────────────────────
  /** `templateId` names the template the read was started for; `template` is null when it is gone. */
  GotTemplateDetail: {
    templateId: Schema.String,
    template: Schema.Union([
      Schema.Null,
      Schema.Struct({
        id: Schema.String,
        name: Schema.String,
        isDefault: Schema.Boolean,
        fields: Schema.Array(FieldDef),
      }),
    ]),
  },
  ChangedEditorName: { text: Schema.String },
  ToggledEditorDefault: {},
  ClickedAddField: {},
  CanceledAddField: {},
  ClickedBackFromField: {},
  ClickedEditField: { id: Schema.String },
  ChangedFieldName: { text: Schema.String },
  ChangedFieldKind: { kind: Schema.String },
  ToggledFieldRequired: {},
  ChangedFieldDefaultValue: { text: Schema.String },
  ToggledFieldDefaultBoolean: {},
  ChangedNewOptionText: { text: Schema.String },
  ConfirmedAddOption: {},
  /** The "New choice" field was emptied after its text was added. */
  CompletedClearNewChoice: {},
  ClickedDeleteOption: { index: Schema.Finite },
  ClickedMoveOption: { index: Schema.Int, direction: Schema.Literals([-1, 1]) },
  ToggledExclusiveOption: { index: Schema.Finite },
  ClickedDeleteField: { id: Schema.String },
  ClickedMoveFieldUp: { id: Schema.String },
  ClickedMoveFieldDown: { id: Schema.String },
  ConfirmedSaveField: {},
  ClickedSaveTemplate: {},
  ClickedCancelEditTemplate: {},
  SucceededSaveTemplate: {},
  RequestedDiscard: {},
  CanceledDiscard: {},
  ConfirmedDiscard: {},

  // ── Start tab (Session start / Resume / Discard) ──────────────────────────
  ChangedSessionNameInput: { text: Schema.String },
  CompletedGeneratePlaceholderName: { name: Schema.String },
  SelectedTemplate: { id: Schema.String },
  ClickedStartSession: {},
  /** `joinedExisting`: another tab's session was already live, so this one was not started. */
  SucceededStartSession: { sessionId: Schema.String, joinedExisting: Schema.Boolean },
  DismissedJoinedSession: {},
  ClickedResumeSession: {},
  ClickedDiscardSession: {},
  ConfirmedDiscardSession: {},
  CanceledDiscardSession: {},
  SucceededDiscardLiveSession: {},
  GotActiveSession: { activeSession: Schema.NullOr(ActiveSessionSummary) },
  FailedSessionOp: { error: Schema.String },
  FailedDetailLoad: {},
  FailedListRead: { list: StoreList },
  ClickedRetryListRead: {},

  // ── Runner (live session form canvas) ─────────────────────────────────────
  GotRunnerData: {
    data: Schema.Union([Schema.Null, RunnerDataSchema]),
  },
  Ticked: { now: Schema.Finite },
  ChangedFieldValue: { taskFieldId: Schema.String, value: Schema.String },
  /** Typing paused, or the page is being hidden or left: write pending answers. */
  SettledFieldInput: {},
  BlurredField: {},
  AdjustedCounter: { taskFieldId: Schema.String, delta: Schema.Literals([-1, 1]) },
  SucceededUpdateFieldValues: {},
  SucceededAdjustCounter: {},
  ClickedRecord: {},
  /** Ctrl/⌘+Enter on the runner: record the open task, or save the one being edited. */
  PressedPrimaryShortcut: {},
  /** `fresh` is false when the task was already recorded (a repeated trigger). */
  SucceededRecordTask: { taskId: Schema.String, fresh: Schema.Boolean },
  /** The recorded-task vibration ran, or was skipped where unsupported. */
  CompletedVibrateRecorded: {},
  ClickedEndSession: {},
  ConfirmedEndSession: {},
  CanceledEndSession: {},
  SucceededEndSession: {},
  ClickedSelectTask: { taskId: Schema.String },
  ToggledTaskList: {},
  ClickedMissingAnswer: { sectionId: Schema.String },
  FocusedSection: { fieldId: Schema.Union([Schema.Null, Schema.String]) },
  ClickedCancelEdit: {},
  ClickedSaveEdit: {},
  TaskEditStarted: { taskId: Schema.String },
  /** `savedTaskId` names the task whose edit was saved; null after cancel or switching. */
  TaskEditFinished: { savedTaskId: Schema.NullOr(Schema.String) },
  FailedRunnerOp: { error: Schema.String },
  DismissedRunnerError: {},
  ToggledSidebar: {},

  // ── History tab + Session detail + CSV ──────────────────────────────────────
  GotHistory: { history: Schema.Array(HistorySessionSummary) },
  /** `sessionId` names the session the read was started for; `detail` is null when it is gone. */
  GotHistoryDetail: { sessionId: Schema.String, detail: Schema.NullOr(HistorySessionDetail) },
  RequestedHistoryDelete: { id: Schema.String, displayName: Schema.String },
  OpenedHistoryActions: { id: Schema.String },
  ClosedHistoryActions: {},
  CanceledHistoryDelete: {},
  ConfirmedHistoryDelete: {},
  SucceededDeleteHistorySession: {},
  ClickedHistoryRow: { id: Schema.String },
  ClickedEditHistoryName: {},
  ChangedEditHistoryName: { text: Schema.String },
  ConfirmedEditHistoryName: {},
  CanceledEditHistoryName: {},
  SucceededRenameHistorySession: {},
  FailedHistoryOp: { error: Schema.String },
  ClickedHistoryTask: { taskId: Schema.String },
  DismissedHistoryTask: {},
  ClickedExportHistoryCsv: {
    sessionId: Schema.String,
    spreadsheetSafe: Schema.optionalKey(Schema.Boolean),
  },
  SucceededExportSessionCsv: { filename: Schema.String },
  FailedExportSessionCsv: { error: Schema.String },
  DismissedHistoryError: {},
});
export type Message = typeof Message.Type;

/** One handler per Message tag; update modules pick the tags they own. */
export type MessageHandlers<Result> = {
  readonly [M in Message as M["_tag"]]: (message: M) => Result;
};

/** A Command a root handler issues; its result is a Message, or nothing to report. */
export type AppCommand = Command.Command<Message | Component.Noop>;

/** What a root handler returns: the next Model and the Commands to run. */
export type UpdateResult<Model> = Readonly<{
  model: Model;
  commands?: ReadonlyArray<AppCommand>;
}>;

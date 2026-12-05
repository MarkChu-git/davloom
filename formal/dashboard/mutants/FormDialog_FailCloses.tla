------------------------------ MODULE FormDialog_FailCloses ------------------------------
(***************************************************************************)
(* One shared form dialog (New folder / Rename / Move / Copy) and a submit  *)
(* that finishes after the person already closed or replaced the form.      *)
(*                                                                         *)
(* Code modeled                                                            *)
(*   apps/web/src/features/shell/useFormDialog.tsx:23-64  one {content,    *)
(*       isOpen} slot per hook; show(next) replaces the content; hide()     *)
(*       only does setIsOpen(false) -- it does not know which form asks     *)
(*   apps/web/src/features/files/dialogs.tsx:56-70  useSubmit: isSaving     *)
(*       guard per form instance; the Cancel button is never disabled (:43)  *)
(*   FileExplorerPage.tsx:410-442 (New folder), 444-489 (Rename),          *)
(*       500-551 (Move/Copy): after the request and `await refresh()`, the *)
(*       onSubmit closure calls nameDialog.hide(..) / transferDialog.hide() *)
(*       itself, whichever form the slot holds by then                      *)
(*                                                                         *)
(* Abstracted away: the request itself (it succeeds or the form gets a      *)
(* problem and stays), refresh(), toasts, focus return.                     *)
(*                                                                         *)
(* FIX_OWNER: FALSE = as is. TRUE = hide() only closes the slot when it    *)
(* still holds the form that asked (compare the form's key).                *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Forms, FIX_OWNER

VARIABLES
  content,  \* which form instance the slot renders (0 = none yet)
  isOpen,   \* dialog open
  fs,       \* form -> "unused" | "editing" | "saving" | "done"
  typed,    \* form -> the person typed something into it
  foreign   \* a completion closed a DIFFERENT form than its own

vars == <<content, isOpen, fs, typed, foreign>>

Init == /\ content = 0 /\ isOpen = FALSE
        /\ fs = [f \in Forms |-> "unused"] /\ typed = [f \in Forms |-> FALSE]
        /\ foreign = FALSE

\* show(next): a new form instance replaces the content and the dialog opens.
Show(f) ==
  /\ fs[f] = "unused"
  /\ content' = f /\ isOpen' = TRUE /\ fs' = [fs EXCEPT ![f] = "editing"]
  /\ UNCHANGED <<typed, foreign>>

Type(f) ==
  /\ content = f /\ isOpen /\ fs[f] = "editing" /\ ~typed[f]
  /\ typed' = [typed EXCEPT ![f] = TRUE]
  /\ UNCHANGED <<content, isOpen, fs, foreign>>

\* useSubmit.submit: `if (isSaving) return; setIsSaving(true); onSubmit(value)`.
Submit(f) ==
  /\ content = f /\ isOpen /\ fs[f] = "editing"
  /\ fs' = [fs EXCEPT ![f] = "saving"]
  /\ UNCHANGED <<content, isOpen, typed, foreign>>

\* Cancel button / header X / Escape -> hide(): only setIsOpen(false). The form
\* stays mounted and keeps saving.
Cancel ==
  /\ isOpen
  /\ isOpen' = FALSE
  /\ UNCHANGED <<content, fs, typed, foreign>>

\* The request of form f succeeded: its onSubmit closure now calls hide().
Succeed(f) ==
  /\ fs[f] = "saving"
  /\ fs' = [fs EXCEPT ![f] = "done"]
  /\ IF FIX_OWNER /\ content # f
       THEN UNCHANGED <<content, isOpen, foreign>>
       ELSE /\ isOpen' = FALSE
            /\ foreign' = (foreign \/ (isOpen /\ content # f))
            /\ UNCHANGED content
  /\ UNCHANGED typed

\* The request was refused: the problem shows in f's own state; the dialog is untouched.
Fail(f) ==
  /\ fs[f] = "saving"
  /\ fs' = [fs EXCEPT ![f] = "editing"] /\ isOpen' = FALSE
  /\ UNCHANGED <<content, typed, foreign>>

Next == \E f \in Forms : Show(f) \/ Type(f) \/ Submit(f) \/ Succeed(f) \/ Fail(f)
        \/ Cancel

Spec == Init /\ [][Next]_vars /\ \A f \in Forms : WF_vars(Succeed(f)) /\ WF_vars(Fail(f))

(* ------------------------------ Properties ----------------------------- *)

\* A finishing request never closes a form it did not belong to.
NoForeignClose == ~foreign

\* The person's typing in the open form is never discarded by someone else's completion.
NoTypedInputDiscarded ==
  ~(foreign /\ \E f \in Forms : typed[f] /\ fs[f] = "editing" /\ content = f /\ ~isOpen)

\* A refused request leaves the dialog as it was, so its problem can be read.
FailKeepsDialog ==
  [][\A f \in Forms : (fs[f] = "saving" /\ fs'[f] = "editing") => isOpen' = isOpen]_vars

\* Every request that was sent finishes.
SavingEnds == \A f \in Forms : fs[f] = "saving" ~> fs[f] # "saving"
=============================================================================

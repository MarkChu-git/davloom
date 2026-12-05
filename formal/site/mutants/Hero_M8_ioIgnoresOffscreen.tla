---------------------------- MODULE Hero_M8_ioIgnoresOffscreen ----------------------------
(***************************************************************************)
(* The lifecycle of the landing page's WebGL light: attach, the            *)
(* requestAnimationFrame loop, context loss and restore, tab visibility,   *)
(* off-screen, resize, and unmount (also React StrictMode's mount, unmount, *)
(* mount).                                                                 *)
(*                                                                         *)
(* Code modelled (apps/site/src/effects/HeroLight.tsx)                     *)
(*   :146-300  attachHeroLight: getContext/build/appendChild (:152-166),   *)
(*             state `resources lost onScreen frameId lastMs width height` *)
(*             (:187-194), canRun (:225), tick (:227-239), wake (:241-246),*)
(*             sleep (:247-251), resize (:253-261) and measure (:262-265), *)
(*             ResizeObserver (:267-273), IntersectionObserver (:274-285), *)
(*             visibilitychange (:287-290), onLost (:324-330), onRestored  *)
(*             (:331-338), listeners (:339-352), start-up order            *)
(*             `wake(); measure();` (:354-357), cleanup (:359-381)         *)
(*   :383-405  the HeroLight component: ONE effect with [] deps that       *)
(*             returns attachHeroLight's cleanup (StrictMode runs it twice) *)
(*   components/Landing.tsx:393-424  mounted after requestIdleCallback      *)
(*                                                                         *)
(* Abstractions                                                            *)
(*   - Each attachment (one effect run) is a generation g in 1..G; the     *)
(*     component creates a new canvas and context per generation.          *)
(*   - Scene maths, shaders, uniforms, colour scheme and pointer handling  *)
(*     are not modelled: only what decides whether a frame is scheduled    *)
(*     or drawn. `reduced` motion changes the scene, not the loop.         *)
(*   - Browser events are queued flags delivered later (lost/restored,     *)
(*     visibility, IntersectionObserver, ResizeObserver). A listener that  *)
(*     was removed never sees its queued event.                            *)
(*   - A rendering opportunity is "raf" (animation frame callbacks), then  *)
(*     "ro" (IntersectionObserver and ResizeObserver callbacks, after      *)
(*     layout), then Paint: ResizeObserver callbacks run AFTER rAF         *)
(*     callbacks in the same frame (HTML update-the-rendering order).      *)
(*   - Tasks (visibility change, context events, window resize, input)     *)
(*     run between frames.                                                  *)
(*   - Context restore is allowed only after onLost ran and cancelled the  *)
(*     event (the browser restores only a cancelled loss).                  *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets, Sequences

CONSTANTS
  G,                   \* attachments (effect runs): 2 covers StrictMode's mount/unmount/mount
  MaxOps,              \* bound on environment toggles
  DrawOnResizeAlways   \* FALSE = the code as it is (`if (frameId === 0) draw()`); TRUE = proposed fix

VARIABLES
  a,        \* a[g]: the attachment's state (record, see Blank)
  due,      \* due[g]: a rAF callback of g was queued when the current frame began
  hidden,   \* document.hidden
  inView,   \* the box intersects the viewport
  cssSize,  \* 0, 1 or 2: the box's size (0 = display:none or collapsed)
  fr,       \* "idle" | "raf" | "ro": position in the rendering opportunity
  flicker,  \* a paint showed a drawn canvas whose buffer a RESIZE had cleared
  flickerAny, \* ... whose buffer had been cleared by anything (resize, context restore)
  drawBad,  \* a draw used a program built on an earlier context epoch
  ops

vars == <<a, due, hidden, inView, cssSize, fr, flicker, flickerAny, drawBad, ops>>

Gens == 1..G

Blank == [ st |-> "none",       \* "none" | "live" | "disposed" | "nogl"
           ctx |-> "live",      \* the real WebGL context: "live" | "lost" | "gone"
           epoch |-> 0,         \* counts context losses
           res |-> FALSE,       \* `resources !== null`
           resEpoch |-> 0,      \* the epoch the resources were built in
           lostFlag |-> FALSE,  \* `lost`
           raf |-> 0,           \* rAF callbacks really pending
           fid |-> 0,           \* `frameId !== 0` (the code's bookkeeping)
           lis |-> FALSE,       \* listeners and observers installed
           canvas |-> FALSE,    \* the canvas is in the box
           onScreen |-> TRUE,   \* `onScreen`
           width |-> 0,         \* `width` (0 = nothing measured / collapsed)
           buf |-> "cleared",   \* the drawing buffer: "cleared" | "valid"
           clearedBy |-> "other", \* why it is cleared: "resize" (canvas.width set) | "other"
           shown |-> FALSE,     \* something was drawn at least once
           canc |-> FALSE,      \* the current loss event was cancelled (preventDefault ran)
           evQ |-> << >>,       \* queued context events, in order: "lost" | "restored"
           visQ |-> FALSE, ioQ |-> FALSE, ioVal |-> TRUE, roQ |-> FALSE ]

Init ==
  /\ a = [g \in Gens |-> Blank]
  /\ due = [g \in Gens |-> FALSE]
  /\ hidden \in BOOLEAN /\ inView \in BOOLEAN /\ cssSize \in 0..2
  /\ fr = "idle" /\ flicker = FALSE /\ flickerAny = FALSE /\ drawBad = FALSE /\ ops = 0

(* ---- pure helpers on one attachment record ---- *)
CanRun(r) == r.onScreen /\ ~hidden /\ ~r.lostFlag /\ r.res           \* :225
Wake(r) == IF r.fid /= 0 \/ ~CanRun(r) THEN r                         \* :241-246
           ELSE [r EXCEPT !.fid = 1, !.raf = r.raf + 1]
Sleep(r) == [r EXCEPT !.fid = 0, !.raf = IF r.fid = 1 THEN r.raf - 1 ELSE r.raf]  \* :247-251
DrawGuard(r) == r.res /\ ~r.lostFlag /\ r.width > 0                   \* :200
Draw(r) == IF DrawGuard(r) THEN [r EXCEPT !.buf = "valid", !.shown = TRUE, !.clearedBy = "other"] ELSE r
\* A draw on a live context with a program from before its last loss is the "resumed a
\* destroyed program" bug.
BadDraw(r) == DrawGuard(r) /\ r.ctx = "live" /\ r.resEpoch /= r.epoch

\* resize(css) :253-261: set the buffer size (this clears it), then draw only if no frame is due.
\* `clearedBy = "resize"` marks the case this model is after: a running loop (a frame is due) whose
\* buffer a resize cleared and nothing redrew.
Resize(r, s) ==
  LET r1 == [r EXCEPT !.width = s, !.buf = IF r.width /= s THEN "cleared" ELSE r.buf,
                      !.clearedBy = IF r.width /= s THEN (IF r.fid = 1 THEN "resize" ELSE "other")
                                          ELSE r.clearedBy]
  IN IF r.fid = 0 \/ DrawOnResizeAlways THEN Draw(r1) ELSE r1

Live(g) == a[g].st = "live"
AnyLive == \E g \in Gens : Live(g)

(* ---- attach (:152-166 and :354-357) ---- *)
NextGen == CHOOSE g \in {x \in Gens : a[x].st = "none"} : \A h \in Gens : (a[h].st = "none") => g <= h

\* A new effect run. WebGL2 may be missing or the program may fail to build: then nothing is
\* attached and attachHeroLight returns null.
Attach ==
  /\ ~AnyLive /\ \E h \in Gens : a[h].st = "none"
  /\ LET g == NextGen IN
     \/ /\ a' = [a EXCEPT ![g] = [Blank EXCEPT !.st = "nogl", !.ctx = "gone"]]
        /\ UNCHANGED <<due, hidden, inView, cssSize, fr, flicker, flickerAny, drawBad, ops>>
     \/ LET r0 == [Blank EXCEPT !.st = "live", !.res = TRUE, !.lis = TRUE, !.canvas = TRUE,
                                !.ioQ = TRUE, !.ioVal = inView, !.roQ = TRUE]
            r1 == Wake(r0)                                   \* wake();
            r2 == [r1 EXCEPT !.width = cssSize]              \* measure(): resize
            r3 == IF r1.fid = 0 THEN Draw(r2) ELSE r2        \*   ... `if (frameId === 0) draw()`
        IN /\ a' = [a EXCEPT ![g] = r3]
           /\ drawBad' = (drawBad \/ (r1.fid = 0 /\ BadDraw(r2)))
           /\ UNCHANGED <<due, hidden, inView, cssSize, fr, flicker, flickerAny, ops>>

(* ---- cleanup (:359-381): all synchronous ---- *)
Cleanup ==
  /\ \E g \in Gens :
       /\ Live(g)
       /\ LET r == Sleep(a[g])                                          \* sleep()
          IN a' = [a EXCEPT ![g] = [r EXCEPT !.st = "disposed",
                                   !.lis = FALSE, !.canvas = FALSE, !.res = FALSE,
                                   !.ctx = "gone",                      \* loseContext()
                                   !.evQ = << >>, !.visQ = FALSE,
                                   !.ioQ = FALSE, !.roQ = FALSE]]
       /\ due' = [due EXCEPT ![g] = FALSE]            \* cancelAnimationFrame also cancels a due callback
  /\ UNCHANGED <<hidden, inView, cssSize, fr, flicker, flickerAny, drawBad, ops>>

(* ---- the rendering opportunity ---- *)
\* visibilitychange is dispatched in the same task that changes document.hidden, so its handler
\* has run before the next frame: no frame begins while a visibility event is still queued.
BeginFrame ==
  /\ fr = "idle" /\ \A g \in Gens : ~a[g].visQ
  /\ fr' = "raf" /\ due' = [g \in Gens |-> a[g].raf > 0]
  /\ UNCHANGED <<a, hidden, inView, cssSize, flicker, flickerAny, drawBad, ops>>

\* tick (:227-239): the callback ran, so frameId is cleared first; draw; schedule if canRun.
Tick(g) ==
  /\ fr = "raf" /\ due[g] /\ a[g].raf > 0
  /\ LET r0 == [a[g] EXCEPT !.raf = @ - 1, !.fid = 0]
         r1 == Draw(r0)
         r2 == IF CanRun(r1) THEN [r1 EXCEPT !.fid = 1, !.raf = r1.raf + 1] ELSE r1
     IN /\ a' = [a EXCEPT ![g] = r2]
        /\ drawBad' = (drawBad \/ BadDraw(r0))
  /\ due' = [due EXCEPT ![g] = FALSE]
  /\ UNCHANGED <<hidden, inView, cssSize, fr, flicker, flickerAny, ops>>

EndRaf ==
  /\ fr = "raf" /\ \A g \in Gens : ~due[g]
  /\ fr' = "ro"
  /\ UNCHANGED <<a, due, hidden, inView, cssSize, flicker, flickerAny, drawBad, ops>>

\* ResizeObserver callback (:267-273).
ROResize(g) ==
  /\ fr = "ro" /\ a[g].roQ /\ a[g].lis
  /\ LET r == [a[g] EXCEPT !.roQ = FALSE]
     IN /\ a' = [a EXCEPT ![g] = Resize(r, cssSize)]
        /\ drawBad' = (drawBad \/ (r.fid = 0 /\ BadDraw(r)))
  /\ UNCHANGED <<due, hidden, inView, cssSize, fr, flicker, flickerAny, ops>>

\* IntersectionObserver callback (:274-285).
IODeliver(g) ==
  /\ fr = "ro" /\ a[g].ioQ /\ a[g].lis
  /\ LET r == [a[g] EXCEPT !.ioQ = FALSE, !.onScreen = TRUE]
     IN a' = [a EXCEPT ![g] = IF r.onScreen THEN Wake(r) ELSE Sleep(r)]
  /\ UNCHANGED <<due, hidden, inView, cssSize, fr, flicker, flickerAny, drawBad, ops>>

\* "On screen as the component knows it": IntersectionObserver callbacks lag the real viewport by a
\* frame, and a canvas whose buffer was cleared while it was off-screen (a context restore) is
\* blank for that frame when it scrolls in. That one-frame lag is browser-level, not a bug of the
\* ordering inside the component, so the check below only counts a canvas the component believes
\* is on screen (onScreen); see README "gaps".
Visible(g) == Live(g) /\ inView /\ a[g].onScreen /\ ~hidden /\ cssSize > 0 /\ a[g].ctx = "live" /\ ~a[g].lostFlag
              /\ a[g].res /\ a[g].width > 0

Paint ==
  /\ fr = "ro"
  /\ flicker' = (flicker \/ \E g \in Gens : Visible(g) /\ a[g].shown /\ a[g].buf = "cleared"
                                                /\ a[g].clearedBy = "resize")
  /\ flickerAny' = (flickerAny \/ \E g \in Gens : Visible(g) /\ a[g].shown /\ a[g].buf = "cleared")
  /\ fr' = "idle"
  /\ UNCHANGED <<a, due, hidden, inView, cssSize, drawBad, ops>>

(* ---- tasks between frames ---- *)
VisEvent(g) ==                                  \* onVisibility (:287-290)
  /\ fr = "idle" /\ a[g].visQ /\ a[g].lis
  /\ LET r == [a[g] EXCEPT !.visQ = FALSE]
     IN a' = [a EXCEPT ![g] = IF hidden THEN Sleep(r) ELSE Wake(r)]
  /\ UNCHANGED <<due, hidden, inView, cssSize, fr, flicker, flickerAny, drawBad, ops>>

LostEvent(g) ==                                 \* onLost (:324-330)
  /\ fr = "idle" /\ a[g].lis /\ a[g].evQ /= << >> /\ Head(a[g].evQ) = "lost"
  /\ LET r == [a[g] EXCEPT !.evQ = Tail(@), !.lostFlag = TRUE, !.canc = TRUE, !.res = FALSE]
     IN a' = [a EXCEPT ![g] = Sleep(r)]
  /\ UNCHANGED <<due, hidden, inView, cssSize, fr, flicker, flickerAny, drawBad, ops>>

RestoredEvent(g) ==                             \* onRestored (:331-338)
  /\ fr = "idle" /\ a[g].lis /\ a[g].evQ /= << >> /\ Head(a[g].evQ) = "restored"
  /\ \E built \in BOOLEAN :
       LET r == [a[g] EXCEPT !.evQ = Tail(@), !.res = built, !.resEpoch = a[g].epoch,
                             !.lostFlag = ~built]
       IN a' = [a EXCEPT ![g] = IF built THEN Wake(r) ELSE r]
  /\ UNCHANGED <<due, hidden, inView, cssSize, fr, flicker, flickerAny, drawBad, ops>>

WinResize(g) ==                                 \* window "resize" -> measure() (:262-265)
  /\ fr = "idle" /\ a[g].lis /\ ops < MaxOps
  /\ LET r == a[g] IN
     /\ a' = [a EXCEPT ![g] = Resize(r, cssSize)]
     /\ drawBad' = (drawBad \/ (r.fid = 0 /\ BadDraw(r)))
  /\ ops' = ops + 1
  /\ UNCHANGED <<due, hidden, inView, cssSize, fr, flicker, flickerAny>>

(* ---- the world ---- *)
ToggleHidden ==
  /\ fr = "idle" /\ ops < MaxOps
  /\ hidden' = ~hidden /\ ops' = ops + 1
  /\ a' = [g \in Gens |-> IF a[g].lis THEN [a[g] EXCEPT !.visQ = TRUE] ELSE a[g]]
  /\ UNCHANGED <<due, inView, cssSize, fr, flicker, flickerAny, drawBad>>

ToggleInView ==
  /\ fr = "idle" /\ ops < MaxOps
  /\ inView' = ~inView /\ ops' = ops + 1
  /\ a' = [g \in Gens |-> IF a[g].lis THEN [a[g] EXCEPT !.ioQ = TRUE, !.ioVal = ~inView] ELSE a[g]]
  /\ UNCHANGED <<due, hidden, cssSize, fr, flicker, flickerAny, drawBad>>

ChangeSize ==
  /\ fr = "idle" /\ ops < MaxOps
  /\ \E s \in 0..2 : s /= cssSize /\ cssSize' = s
  /\ ops' = ops + 1
  /\ a' = [g \in Gens |-> IF a[g].lis THEN [a[g] EXCEPT !.roQ = TRUE] ELSE a[g]]
  /\ UNCHANGED <<due, hidden, inView, fr, flicker, flickerAny, drawBad>>

GpuLose(g) ==
  /\ fr = "idle" /\ ops < MaxOps /\ Live(g) /\ a[g].ctx = "live"
  /\ a' = [a EXCEPT ![g] = [@ EXCEPT !.ctx = "lost", !.epoch = @ + 1, !.canc = FALSE, !.evQ = Append(@, "lost")]]
  /\ ops' = ops + 1
  /\ UNCHANGED <<due, hidden, inView, cssSize, fr, flicker, flickerAny, drawBad>>

\* The browser restores a context only after its loss event was cancelled (onLost ran).
GpuRestore(g) ==
  /\ fr = "idle" /\ Live(g) /\ a[g].ctx = "lost" /\ a[g].canc
  /\ a' = [a EXCEPT ![g] = [@ EXCEPT !.ctx = "live", !.canc = FALSE, !.evQ = Append(@, "restored"), !.buf = "cleared", !.clearedBy = "other"]]
  /\ UNCHANGED <<due, hidden, inView, cssSize, fr, flicker, flickerAny, drawBad, ops>>

Finished == ops = MaxOps /\ ~AnyLive /\ \A g \in Gens : a[g].st /= "none" /\ UNCHANGED vars

Next ==
  \/ Attach \/ Cleanup \/ BeginFrame \/ EndRaf \/ Paint
  \/ ToggleHidden \/ ToggleInView \/ ChangeSize
  \/ \E g \in Gens : Tick(g) \/ ROResize(g) \/ IODeliver(g) \/ VisEvent(g) \/ LostEvent(g)
                     \/ RestoredEvent(g) \/ WinResize(g) \/ GpuLose(g) \/ GpuRestore(g)
  \/ Finished

Fairness ==
  /\ WF_vars(BeginFrame) /\ WF_vars(EndRaf) /\ WF_vars(Paint)
  \* Tasks and observer callbacks are enabled only in some phases of the frame cycle, which
  \* repeats forever: weak fairness would not force them, strong fairness does (every event the
  \* browser queued is eventually delivered).
  /\ \A g \in Gens : WF_vars(Tick(g)) /\ SF_vars(ROResize(g)) /\ SF_vars(IODeliver(g))
                     /\ SF_vars(VisEvent(g)) /\ SF_vars(LostEvent(g)) /\ SF_vars(RestoredEvent(g))

Spec == Init /\ [][Next]_vars /\ Fairness

(* ---------------- properties ---------------- *)

TypeOK ==
  /\ \A g \in Gens : a[g].raf \in 0..3 /\ a[g].fid \in 0..1 /\ a[g].width \in 0..2 /\ Len(a[g].evQ) <= 4
  /\ hidden \in BOOLEAN /\ inView \in BOOLEAN /\ cssSize \in 0..2 /\ ops \in 0..MaxOps

\* Never two animation frames in flight for one attachment, and the code's `frameId` agrees
\* with what is really pending (a leaked frame would make them differ).
AtMostOneFrame == \A g \in Gens : a[g].raf <= 1 /\ a[g].raf = a[g].fid

\* After cleanup nothing of the attachment remains: no frame, no listeners, no canvas, no
\* context, no resources.
DisposedIsClean ==
  \A g \in Gens : a[g].st \in {"disposed", "nogl"}
    => a[g].raf = 0 /\ ~a[g].lis /\ ~a[g].canvas /\ ~a[g].res /\ a[g].ctx = "gone"

\* At most one canvas and one set of listeners at any time (StrictMode double mount).
OneActive == Cardinality({g \in Gens : a[g].canvas}) <= 1 /\ Cardinality({g \in Gens : a[g].lis}) <= 1

\* A frame is only pending when the loop may run: on screen, visible, not lost, resources in
\* hand; an attachment that is not live has none. (Between the browser's event and the handler a
\* frame may still be pending, so this is checked only when no event is queued.)
FrameImpliesRunnable ==
  \A g \in Gens : (a[g].raf > 0 /\ ~a[g].visQ /\ ~a[g].ioQ /\ a[g].evQ = << >>) =>
     (Live(g) /\ CanRun(a[g]) /\ (a[g].lostFlag \/ a[g].ctx = "live"))

\* No program built before a context loss is ever used after the context came back.
NoStaleProgram == ~drawBad

\* The picture never flickers: a visible canvas that has shown the light is never painted
\* cleared.
NoBlankFrame == ~flicker

\* Stronger, and false for a reason outside the resize path: after a context restore while the box is
\* off-screen the buffer stays cleared until the IntersectionObserver wakes the loop, so the first
\* frame back on screen is blank. ACCEPTED (see README).
NoBlankFrameAny == ~flickerAny

\* The loop stops when the document is hidden, and runs again when it is visible.
StopsWhenHidden == \A g \in Gens : (Live(g) /\ hidden) ~> (a[g].raf = 0 \/ ~hidden \/ ~Live(g))
StopsWhenOffscreen == \A g \in Gens : (Live(g) /\ ~inView) ~> (a[g].raf = 0 \/ inView \/ ~Live(g))
ResumesWhenVisible ==
  \A g \in Gens :
    (Live(g) /\ ~hidden /\ inView /\ a[g].res /\ ~a[g].lostFlag)
      ~> (a[g].raf > 0 \/ hidden \/ ~inView \/ ~Live(g) \/ ~a[g].res \/ a[g].lostFlag)

=========================================================================

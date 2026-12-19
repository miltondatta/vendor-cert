/* VCS · Milestone 13 · Examination Environment — interactive prototype.
   Builds on the approved Milestone 12 Candidate Portal (same pages, data and identity). Replaces only the portal's pre-exam route with the
   exam start screen, and adds the distraction-free exam room, interruption/resume, submission, time expiry and evaluation status, handing
   results back to the Milestone 12 result pages. Timer, autosave, network and evaluation are simulated in the browser; nothing is stored. */
/* The implementation lives in ./cand/host.tsx so the unified VCS Interactive Prototype can reuse it; this milestone build is unchanged. */
export { CandidateHost as GeneratedComponent } from './cand/host';

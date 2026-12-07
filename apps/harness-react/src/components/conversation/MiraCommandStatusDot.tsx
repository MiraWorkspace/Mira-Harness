import type { MiraCommandJob } from '../../../../../src/config/miraCommandJobs'

export function MiraCommandStatusDot({ status }: { status: MiraCommandJob['status'] }) {
  return <span className="mira-command-status-dot" data-status={status} aria-hidden="true" />
}

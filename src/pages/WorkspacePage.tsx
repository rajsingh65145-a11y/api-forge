import { useApp } from '../context/AppContext';
import { Badge } from '../components/common';
import { RequestBuilder, ResponseViewer } from '../components/workspace';
import './Pages.css';

export function WorkspacePage() {
  const { activeRequest, environments, activeEnvironmentId } = useApp();
  const activeEnv = environments.find((e) => e.id === activeEnvironmentId);

  return (
    <div className="af-page">
      <div className="af-workspace-title-row">
        <div className="af-workspace-req-name">
          <Badge tone={activeRequest.method}>{activeRequest.method}</Badge>
          <span className="af-workspace-req-name__text">{activeRequest.name}</span>
        </div>

        {activeEnv && (
          <Badge tone="neutral">Env: {activeEnv.name}</Badge>
        )}
      </div>

      <RequestBuilder />
      <ResponseViewer />
    </div>
  );
}

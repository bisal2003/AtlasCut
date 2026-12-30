import React from 'react';
import maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-csp-worker.js?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { LeftStopsPanel } from './LeftStopsPanel';
import { CanvasStage } from './CanvasStage';
import { RightInspector } from './RightInspector';
import { ActiveDialogHost } from './Dialogs';

let workerConfigured = false;
if (!workerConfigured && typeof window !== 'undefined') {
  workerConfigured = true;
  maplibregl.setWorkerUrl(
    new URL(maplibreWorkerUrl, window.location.origin).toString(),
  );
}

export const EditorWorkspace: React.FC<{
  onStartPreview: () => void;
  mobileSheet: 'none' | 'stops' | 'inspector';
  registerThumbnailCapture: (fn: () => string | undefined) => void;
}> = ({ onStartPreview, mobileSheet, registerThumbnailCapture }) => {
  return (
    <>
      <main className="editor-workspace">
        <LeftStopsPanel
          onStartPreview={onStartPreview}
          mobileOpen={mobileSheet === 'stops'}
        />
        <CanvasStage registerThumbnailCapture={registerThumbnailCapture} />
        <RightInspector mobileOpen={mobileSheet === 'inspector'} />
      </main>
      <ActiveDialogHost />
    </>
  );
};

export default EditorWorkspace;

import type { ReactNode } from 'react'
import { defineFeature } from '../../app/feature'
import { ServiceSyncPanel } from './Pco'
import { EditingGuard } from './Cloud'
import { ConnectorGrid } from './ConnectorGrid'
import { pexelsProvider } from './pexelsSearch'
import './integrations.css'

function IntegrationsView(): ReactNode {
  return (
    <div className="ix" data-testid="integrations">
      <h2>Connectors</h2>
      <div className="ix-sub">Connect the places Reach already plans Sunday. Everything you pull in is saved to the workspace, so the service still runs if the internet drops.</div>
      <ConnectorGrid />
    </div>
  )
}

export default defineFeature({
  id: 'integrations',
  views: [{ id: 'integrations', title: "Connectors", order: 70, component: IntegrationsView }],
  background: [EditingGuard],
  searchProviders: [pexelsProvider],
  showPanels: [{ id: 'service-sync', title: 'Planning Center & Notion', order: 15, component: ServiceSyncPanel }]
})

// Web app, database, capture storage and logs. Secrets stay in the existing Key Vault.
param location string = resourceGroup().location
param keyVaultName string
param registryName string
param postgresServerName string
param captureAccountName string
param egressAccountName string
param developerIp string
param appUrl string
param emailFrom string
param livekitUrl string
param speechEndpoint string
param containerImage string
param deployApp bool = true
@secure()
param postgresAdminPassword string

var tags = { project: 'ch-talk' }
var postgresAdminLogin = 'chtalk'
var postgresDatabaseName = 'two_voices'
var acrPullRoleId = '7f951dda-4ed3-4680-a7ca-43fe172d538d'
var blobContributorRoleId = 'ba92f5b4-2d11-453d-a403-e96b0029c9fe'
var queueContributorRoleId = '974c5e8b-45b9-4653-ba55-5f855dd0fb88'

resource kv 'Microsoft.KeyVault/vaults@2023-07-01' existing = {
  name: keyVaultName
}

resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'ch-talk-web-id'
  location: location
  tags: tags
}

resource kvPolicy 'Microsoft.KeyVault/vaults/accessPolicies@2023-07-01' = {
  parent: kv
  name: 'add'
  properties: {
    accessPolicies: [
      {
        tenantId: tenant().tenantId
        objectId: identity.properties.principalId
        permissions: {
          secrets: [ 'get' ]
        }
      }
    ]
  }
}

resource registry 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: registryName
  location: location
  tags: tags
  sku: { name: 'Basic' }
  properties: {
    adminUserEnabled: false
  }
}

resource acrPull 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(registry.id, identity.id, acrPullRoleId)
  scope: registry
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', acrPullRoleId)
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource logs 'Microsoft.OperationalInsights/workspaces@2022-10-01' = {
  name: 'ch-talk-logs'
  location: location
  tags: tags
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
  }
}

resource insights 'Microsoft.Insights/components@2020-02-02' = {
  name: 'ch-talk-ai'
  location: location
  tags: tags
  kind: 'web'
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: logs.id
  }
}

resource environment 'Microsoft.App/managedEnvironments@2025-07-01' = {
  name: 'ch-talk-env'
  location: location
  tags: tags
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logs.properties.customerId
        sharedKey: logs.listKeys().primarySharedKey
      }
    }
  }
}

resource postgres 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: postgresServerName
  location: location
  tags: tags
  sku: {
    name: 'Standard_D2ds_v5'
    tier: 'GeneralPurpose'
  }
  properties: {
    version: '17'
    administratorLogin: postgresAdminLogin
    administratorLoginPassword: postgresAdminPassword
    storage: { storageSizeGB: 32 }
    backup: {
      backupRetentionDays: 7
      geoRedundantBackup: 'Disabled'
    }
    highAvailability: { mode: 'Disabled' }
    network: { publicNetworkAccess: 'Enabled' }
  }
}

resource postgresTls 'Microsoft.DBforPostgreSQL/flexibleServers/configurations@2024-08-01' = {
  parent: postgres
  name: 'require_secure_transport'
  properties: {
    source: 'user-override'
    value: 'on'
  }
}

resource postgresDb 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  parent: postgres
  name: postgresDatabaseName
  properties: {
    charset: 'UTF8'
    collation: 'en_US.utf8'
  }
}

resource postgresAzure 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2024-08-01' = {
  parent: postgres
  name: 'AllowAzureServices'
  properties: {
    startIpAddress: '0.0.0.0'
    endIpAddress: '0.0.0.0'
  }
}

resource postgresDeveloper 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2024-08-01' = {
  parent: postgres
  name: 'AllowDeveloper'
  properties: {
    startIpAddress: developerIp
    endIpAddress: developerIp
  }
}

resource capture 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: captureAccountName
  location: location
  tags: tags
  sku: { name: 'Standard_LRS' }
  kind: 'StorageV2'
  properties: {
    allowBlobPublicAccess: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    allowSharedKeyAccess: false
  }
}

resource captureQueueService 'Microsoft.Storage/storageAccounts/queueServices@2023-05-01' = {
  parent: capture
  name: 'default'
}

resource jobsQueue 'Microsoft.Storage/storageAccounts/queueServices/queues@2023-05-01' = {
  parent: captureQueueService
  name: 'jobs'
}

resource captureBlobContributor 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(capture.id, identity.id, blobContributorRoleId)
  scope: capture
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', blobContributorRoleId)
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource captureQueueContributor 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(capture.id, identity.id, queueContributorRoleId)
  scope: capture
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', queueContributorRoleId)
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource web 'Microsoft.App/containerApps@2025-07-01' = if (deployApp) {
  name: 'ch-talk-web'
  location: location
  tags: tags
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${identity.id}': {}
    }
  }
  properties: {
    environmentId: environment.id
    configuration: {
      ingress: {
        external: true
        targetPort: 3000
        transport: 'auto'
        allowInsecure: false
      }
      registries: [
        {
          server: registry.properties.loginServer
          identity: identity.id
        }
      ]
      secrets: [
        {
          name: 'database-url'
          keyVaultUrl: '${kv.properties.vaultUri}secrets/database-url'
          identity: identity.id
        }
        {
          name: 'better-auth-secret'
          keyVaultUrl: '${kv.properties.vaultUri}secrets/auth-secret'
          identity: identity.id
        }
        {
          name: 'google-client-id'
          keyVaultUrl: '${kv.properties.vaultUri}secrets/google-client-id'
          identity: identity.id
        }
        {
          name: 'google-client-secret'
          keyVaultUrl: '${kv.properties.vaultUri}secrets/google-client-secret'
          identity: identity.id
        }
        {
          name: 'resend-api-key'
          keyVaultUrl: '${kv.properties.vaultUri}secrets/resend-api-key'
          identity: identity.id
        }
        {
          name: 'livekit-api-secret'
          keyVaultUrl: '${kv.properties.vaultUri}secrets/livekit-secret'
          identity: identity.id
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'web'
          image: containerImage
          resources: {
            cpu: json('4.0')
            memory: '8Gi'
          }
          env: [
            { name: 'NODE_ENV', value: 'production' }
            { name: 'PORT', value: '3000' }
            { name: 'HOSTNAME', value: '0.0.0.0' }
            { name: 'DATABASE_URL', secretRef: 'database-url' }
            { name: 'BETTER_AUTH_SECRET', secretRef: 'better-auth-secret' }
            { name: 'BETTER_AUTH_URL', value: appUrl }
            { name: 'APP_URL', value: appUrl }
            { name: 'GOOGLE_CLIENT_ID', secretRef: 'google-client-id' }
            { name: 'GOOGLE_CLIENT_SECRET', secretRef: 'google-client-secret' }
            { name: 'RESEND_API_KEY', secretRef: 'resend-api-key' }
            { name: 'EMAIL_FROM', value: emailFrom }
            { name: 'CAPTURE_ACCOUNT', value: captureAccountName }
            { name: 'EGRESS_ACCOUNT', value: egressAccountName }
            { name: 'LIVEKIT_URL', value: livekitUrl }
            { name: 'LIVEKIT_API_KEY', value: 'chtalk' }
            { name: 'LIVEKIT_API_SECRET', secretRef: 'livekit-api-secret' }
            { name: 'SPEECH_ENDPOINT', value: speechEndpoint }
            { name: 'AZURE_CLIENT_ID', value: identity.properties.clientId }
            { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: insights.properties.ConnectionString }
          ]
          probes: [
            {
              type: 'Startup'
              httpGet: { path: '/api/health', port: 3000 }
              periodSeconds: 5
              failureThreshold: 30
            }
            {
              type: 'Liveness'
              httpGet: { path: '/api/health', port: 3000 }
              periodSeconds: 10
            }
            {
              type: 'Readiness'
              httpGet: { path: '/api/health', port: 3000 }
              periodSeconds: 5
            }
          ]
        }
      ]
      scale: {
        minReplicas: 2
        maxReplicas: 2
      }
    }
  }
  dependsOn: [
    acrPull
    kvPolicy
    postgresDb
    postgresAzure
    postgresTls
  ]
}

output registryLoginServer string = registry.properties.loginServer
output captureAccountName string = capture.name
output postgresFqdn string = postgres.properties.fullyQualifiedDomainName
output webFqdn string = web.?properties.configuration.ingress.fqdn ?? ''
output customDomainVerificationId string = web.?properties.customDomainVerificationId ?? ''
output appInsightsName string = insights.name

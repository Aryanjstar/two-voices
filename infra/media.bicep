// Call VM (LiveKit) and recording VM (Egress). Neither accepts SSH; use `az vm run-command`.
param location string = resourceGroup().location
param callSize string = 'Standard_DC4s_v3'
param recorderSize string = 'Standard_DC8s_v3'
param dnsLabel string
param sshPublicKey string
@secure()
param callInit string
@secure()
param recorderInit string
var tags = { project: 'ch-talk' }

resource callNsg 'Microsoft.Network/networkSecurityGroups@2024-05-01' = {
  name: 'ch-talk-call-nsg'
  location: location
  tags: tags
  properties: {
    securityRules: [
      { name: 'web', properties: { priority: 100, direction: 'Inbound', access: 'Allow', protocol: 'Tcp', sourceAddressPrefix: 'Internet', sourcePortRange: '*', destinationAddressPrefix: '*', destinationPortRanges: [ '80', '443', '7881' ] } }
      { name: 'media', properties: { priority: 110, direction: 'Inbound', access: 'Allow', protocol: 'Udp', sourceAddressPrefix: 'Internet', sourcePortRange: '*', destinationAddressPrefix: '*', destinationPortRanges: [ '3478', '50000-60000' ] } }
    ]
  }
}
resource recNsg 'Microsoft.Network/networkSecurityGroups@2024-05-01' = {
  name: 'ch-talk-rec-nsg'
  location: location
  tags: tags
  properties: { securityRules: [] }
}
resource vnet 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'ch-talk-vnet'
  location: location
  tags: tags
  properties: {
    addressSpace: { addressPrefixes: [ '10.20.0.0/16' ] }
    subnets: [
      { name: 'call', properties: { addressPrefix: '10.20.1.0/24', networkSecurityGroup: { id: callNsg.id } } }
      { name: 'recorder', properties: { addressPrefix: '10.20.2.0/24', networkSecurityGroup: { id: recNsg.id } } }
    ]
  }
}
var vms = [
  { name: 'call', size: callSize, ip: '10.20.1.4', init: callInit }
  { name: 'recorder', size: recorderSize, ip: '10.20.2.4', init: recorderInit }
]
// The recorder's public IP is for outbound traffic only; its NSG allows nothing in from the internet.
resource ips 'Microsoft.Network/publicIPAddresses@2024-05-01' = [for v in vms: {
  name: 'ch-talk-${v.name}-ip'
  location: location
  tags: tags
  sku: { name: 'Standard' }
  properties: { publicIPAllocationMethod: 'Static', dnsSettings: v.name == 'call' ? { domainNameLabel: dnsLabel } : null }
}]
resource nics 'Microsoft.Network/networkInterfaces@2024-05-01' = [for (v, i) in vms: {
  name: 'ch-talk-${v.name}-nic'
  location: location
  tags: tags
  properties: {
    ipConfigurations: [ { name: 'main', properties: { subnet: { id: '${vnet.id}/subnets/${v.name}' }, privateIPAllocationMethod: 'Static', privateIPAddress: v.ip, publicIPAddress: { id: ips[i].id } } } ]
  }
}]
resource vm 'Microsoft.Compute/virtualMachines@2024-07-01' = [for (v, i) in vms: {
  name: 'ch-talk-${v.name}'
  location: location
  tags: tags
  properties: {
    hardwareProfile: { vmSize: v.size }
    storageProfile: {
      imageReference: { publisher: 'Canonical', offer: 'ubuntu-24_04-lts', sku: 'server', version: 'latest' }
      osDisk: { createOption: 'FromImage', diskSizeGB: 128, managedDisk: { storageAccountType: 'Premium_LRS' }, deleteOption: 'Delete' }
    }
    osProfile: {
      computerName: 'ch-talk-${v.name}'
      adminUsername: 'chadmin'
      customData: base64(v.init)
      linuxConfiguration: { disablePasswordAuthentication: true, ssh: { publicKeys: [ { path: '/home/chadmin/.ssh/authorized_keys', keyData: sshPublicKey } ] } }
    }
    networkProfile: { networkInterfaces: [ { id: nics[i].id } ] }
  }
}]
output rtcHost string = ips[0].properties.dnsSettings.fqdn

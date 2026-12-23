// Variateur d'éclairage (composant « light:N ») : même allumage et même extinction qu'un relais, avec d'autres méthodes du module.
// Le client d'un équipement à variateur est enveloppé ici, pour que les plannings, les scénarios, le délestage et la console commandent un
// variateur comme un relais, sans avoir à le distinguer.
'use strict';

class DimmerClient {
  constructor(base) {
    this.base = base;
    // Une liaison par Internet n'a pas callPost : son absence doit rester visible
    if (base.callPost) this.callPost = (method, params) => base.callPost(method, params);
  }
  get host() { return this.base.host; }
  call(method, params) { return this.base.call(method, params); }
  getDeviceInfo() { return this.base.getDeviceInfo(); }
  getStatus() { return this.base.getStatus(); }
  setSwitch(id, on) { return this.base.call('Light.Set', { id, on }); }
  // État relu puis commande explicite : une seule méthode de commande à permettre sur une liaison par Internet
  async toggle(id) {
    const light = (await this.base.getStatus())[`light:${id}`];
    if (typeof light?.output !== 'boolean') throw new Error('Le module ne donne pas l\'état de son variateur');
    return this.setSwitch(id, !light.output);
  }
}

module.exports = { DimmerClient };

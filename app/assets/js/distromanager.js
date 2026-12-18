const { DistributionAPI } = require('helios-core/common')
const ConfigManager = require('./configmanager')
const bundledDistribution = require('../../distribution.json')

class CreateDistributionAPI extends DistributionAPI {
    async pullLocal() {
        return bundledDistribution
    }

    async changeSource() {
        throw new Error('Create 서버 전용 런처입니다.')
    }
}

exports.REMOTE_DISTRO_URL = ''

exports.DistroAPI = new CreateDistributionAPI(
    ConfigManager.getLauncherDirectory(),
    null,
    null,
    '',
    true
)

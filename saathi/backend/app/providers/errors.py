class ProviderUnavailable(RuntimeError):
    pass


class ProviderNotConfigured(ProviderUnavailable):
    pass

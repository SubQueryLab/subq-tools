export interface Scope {
	kv: string;
	path: string;
}

export interface AppRoleAuth {
  method: 'approle'
  roleId: string
  secretId: string
}

type UserpassAuth = {
  method?: 'userpass'
  username: string
  password: string
}

export interface Config {
	host: string;
	auth: UserpassAuth | AppRoleAuth;
	scopes: Record<string, Scope>;
}

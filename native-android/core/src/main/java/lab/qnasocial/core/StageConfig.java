package lab.qnasocial.core;

import java.net.URI;
import java.util.regex.Pattern;

/** Public SDK identifiers only. An explicit stage build cannot fall back to fixtures. */
public final class StageConfig {
    private static final Pattern PROJECT=Pattern.compile("(?:tellmetoo|qna-social)-staging(?:-[a-z0-9-]{1,24})?");
    public final String projectId,apiKey,appId,webClientId,apiOrigin;
    private StageConfig(String p,String k,String a,String w,String o){projectId=p;apiKey=k;appId=a;webClientId=w;apiOrigin=o;}
    public static StageConfig parse(boolean mode,String p,String k,String a,String w,String origin){
        if(!mode||p==null||k==null||a==null||w==null||origin==null)return null;
        try{
            URI u=new URI(origin);
            String h=u.getHost();
            if(!PROJECT.matcher(p).matches()||!k.matches("AIza[A-Za-z0-9_-]{35}")||!a.matches("1:[0-9]+:android:[a-fA-F0-9]{10,}")
                    ||!w.matches("[0-9]+-[A-Za-z0-9_-]+\\.apps\\.googleusercontent\\.com")||!"https".equals(u.getScheme())||h==null||!h.endsWith(".workers.dev")
                    ||!h.split("\\.",-1)[0].equals(p)||u.getUserInfo()!=null||u.getPort()!=-1||u.getQuery()!=null||u.getFragment()!=null
                    ||(u.getPath()!=null&&!u.getPath().isEmpty()&&!"/".equals(u.getPath())))return null;
            return new StageConfig(p,k,a,w,"https://"+h);
        }catch(Exception e){return null;}
    }
}

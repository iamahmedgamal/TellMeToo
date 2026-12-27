package lab.qnasocial.core;

import java.util.concurrent.atomic.AtomicBoolean;

/** Old requests cannot be reused under a new Firebase UID after sign-out. */
public final class StageSessionGuard {
    private final String uid;
    private final AtomicBoolean active=new AtomicBoolean(true);
    public StageSessionGuard(String uid){if(uid==null||uid.isEmpty())throw new IllegalArgumentException("missing_identity");this.uid=uid;}
    public boolean accepts(String currentUid){return active.get()&&uid.equals(currentUid);}
    public void close(){active.set(false);}
}

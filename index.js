const express = require("express");
const swaggerUi = require("swagger-ui-express");
const openapi = require("./openapi.json");
const {pool , initDatabase } = require("./db") ;
const {getTasks , getTaskId , insertTask , findTask , updateTask , deleteTask} = require("./taskQueries") ;

const supabase = require('./supabaseClient.js') ;  // importing the supabase object 
const authenticateToken = require("./authMiddleware"); // auth middleware 
const { createClient } = require("@supabase/supabase-js");
const revokedTokens = require("./revokedTokens");

const app = express();
const PORT = process.env.PORT || 3000;

app.use("/docs", swaggerUi.serve, swaggerUi.setup(openapi));

const describe = {
  name: "Task API",
  version: "1.0",
  endpoints: ["/tasks"],
};

const status = { status: "ok" };

app.use(express.json()); // middleware  

// --------------------------------------------------
// STAGE - 2 -- moved queries into taskQueries.js
app.get("/", (req, res) => {
  res.json(describe) ;
});

app.get("/health", (req, res) => {
  res.json(status);
});

app.get("/tasks", async(req, res) => {
  try{
    const tasks = await getTasks();  // since get task is async it return a promise so instead we should await
    res.json(tasks.rows) ;
  }catch (error){
    console.error(error);
    res.status(500).json({
      error : "Failed to fetch tasks"
    });
  }
});

app.get("/tasks/:id",async (req, res) => {
  try{
    const task = await getTaskId(req.params.id) ;
    if (task.rowCount != 0) {
      res.json(task.rows);
    } else {
      res.status(404).json({ error: `Task ${req.params.id} not found` });
    }
  }catch (error){
    console.error(error);
    res.status(500).json({
      error : `Failed to fecth task ${req.params.id}`
    });
  }
});

// --------------------------------------------------
// STAGE - 3 -- create a task

app.post("/tasks", async(req, res) => {
  try{
    if (Object.keys(req.body).length === 0) {
      res.status(400).json({ error: "Body of POST request cannot be empty" });
      return;
    } else if (!req.body.title) {
      res.status(400).json({ error: "Title not found in request" });
    } else {
      // .trim() method removes the extra spaces before and after the string
      if (req.body.title.trim() === "") {
        res.status(400).json({ error: "Title cannot be empty" });
        res.end();
      } else {
        const task =  await insertTask(req.body.title) ;
        res.status(201).json(task.rows) ;
      }
    }
  } catch(error){
    console.error(error);
    res.status(500).json({
      error : `Failed to create task`
    });
  }
});

// -- update a task -- 
app.put("/tasks/:id", async (req, res) => {
  try {
    const id = req.params.id;
    const task = await findTask(id);

    // Task doesn't exist
    if (task.rowCount === 0) {
        return res.status(404).json({
            error: `Task ${id} not found`
        });
    }

    // Empty body
    if (Object.keys(req.body).length === 0) {
        return res.status(400).json({
            error: "Body of PUT request cannot be empty"
        });
    }

    // Neither title nor done was provided
    if (
        req.body.title === undefined &&
        req.body.done === undefined
    ) {
        return res.status(400).json({
            error: "Title or done not found in request"
        });
    }

    let title = req.body.title;
    let done = req.body.done;

    // Keep existing title if title wasn't provided
    if (title === undefined) {
        title = task.rows[0].title;
    }

    // Keep existing done if done wasn't provided
    if (done === undefined) {
        done = task.rows[0].done;
    }

    // Don't allow empty title
    if (typeof title === "string" && title.trim() === "") {
        return res.status(400).json({
            error: "Title cannot be empty"
        });
    }

    const updatedTask = await updateTask(id, title, done);
    res.status(200).json(updatedTask.rows);

  } catch (error) {
      console.error(error);

      res.status(500).json({
          error: `Failed to update task ${req.params.id}`
      });
  }
});

// important note : javascript returns undefined if we try to access a key that doesnt exist
// deleting a task 

app.delete("/tasks/:id", async(req, res) => {
  try{
    const result = await deleteTask(req.params.id) ;
    if(result.rowCount == 0){
      return res.status(404).json({error : `Task ${req.params.id} not found`});
    }else{
      return res.status(204).end() ;
    }

  }catch(error){
    console.error(error);
    res.status(500).json({
      error : `Failed to delete task ${req.params.id}`
    });
  }
});

// CREATING THE SIGNUP ROUTE --- 
app.post("/auth/signup" , async (req, res)=>{
  try {
    const {email , password} = req.body ;
    if(!email || !password){
      return res.status(400).json({
        error : "Email and Password are mandatory"
      }) ;
    }

    const {data , error} = await supabase.auth.signUp({
      email , 
      password 
    });

    if(error){
      return res.status(400).json({
        error : error.message
      });
    }

    return res.status(201).json({
      user : data.user
    });

  } catch(err){
    console.error(err) ;

    return res.status(500).json({
      error : "Failed to Create user"
    }) ;
  }
});

//CREATING LOGIN ROUTE
app.post("/auth/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                error: "Email and password are required"
            });
        }

        const { data, error } =
            await supabase.auth.signInWithPassword({
                email,
                password
            });

        if (error || !data.session) {
            return res.status(401).json({
                error: "Invalid login credentials"
            });
        }

        return res.status(200).json({
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token
        });

    } catch (error) {
        console.error(error);

        return res.status(500).json({
            error: "Failed to login"
        });
    }
});

// LOGOUT ROUTE: validate even on retries, then revoke this exact caller token.
app.post("/auth/logout", async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !/^Bearer\s+\S+$/i.test(authHeader)) {
        return res.status(401).json({ error: "Access token required" });
    }

    const token = authHeader.replace(/^Bearer\s+/i, "");
    try {
        const { data, error } = await supabase.auth.getUser(token);
        if (error || !data.user) {
            return res.status(401).json({ error: "Invalid or expired token" });
        }

        if (await revokedTokens.isRevoked(token)) {
            return res.status(204).end();
        }

        const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
        if (!Number.isInteger(payload.exp) || payload.exp * 1000 <= Date.now()) {
            return res.status(401).json({ error: "Invalid or expired token" });
        }
        await revokedTokens.reserve(token, new Date(payload.exp * 1000));

        // Supabase Auth SDK: admin.signOut(jwt, scope) sends this exact JWT
        // as Authorization to POST /logout?scope=local (verified in installed SDK).
        const { error: revokeError } = await supabase.auth.admin.signOut(token, "local");
        if (revokeError) {
            await revokedTokens.clearPending(token);
            console.error("Supabase session revocation failed:", revokeError);
            return res.status(502).json({ error: "Unable to revoke Supabase session" });
        }

        try {
            await revokedTokens.markRevoked(token);
        } catch (dbError) {
            console.error("Persistent token revocation failed:", dbError);
            return res.status(503).json({ error: "Unable to persist token revocation" });
        }

        return res.status(204).end();
    } catch (err) {
        console.error("Logout failed:", err);
        return res.status(502).json({ error: "Unable to revoke Supabase session" });
    }
});

// Public route
app.get("/public/info", (req, res) => {
    return res.status(200).json({
        message: "Welcome stranger! This info is public."
    });
});

// protected route stage 4

app.get("/protected/profile", authenticateToken, (req, res) => {
    return res.status(200).json({
        user: {
            id: req.user.id,
            email: req.user.email,
            created_at: req.user.created_at
        }
    });
});
// another protected route
app.get("/protected/dashboard", authenticateToken, (req, res) => {
    return res.status(200).json({
        message: `Welcome ${req.user.email} to your dashboard!`
    });
});

// --------------------------------------------------
// STAGE - 1 
async function start(){
  try{
    await initDatabase() ;

    console.log("Server running and connected to Supabase."); 

    app.listen(PORT,()=>{
      console.log(`App is listening to port ${PORT}`);
    });
  }
  catch(error){
    console.error("Failed to start application : ",error);
    process.exit(1);

    // if postgresSQL isn't available there is no point in keeping your API running
    // so process.exit(1); terminates Node with a failure status
  }
}

start() ;
